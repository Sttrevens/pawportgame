#!/usr/bin/env python3
"""Move a cat house board to another Wi-Fi network over its USB serial port.

The firmware keeps its network in NVS (namespace cat-wifi, key network, a JSON string).
Its own `wifi` serial command only listens on the native USB port, so this tool goes
through the bootloader instead: it backs up the board's NVS partition, writes a new one
holding only the new network, restarts the board and waits for it to come online.

  python3 set-wifi.py                 ask for the network, write it, wait for the board
  python3 set-wifi.py --port B --copy-from A   give board B the network board A already has
  python3 set-wifi.py --port B --copy-from A --firmware-serial
                                      same, through board B's own `wifi` serial command (the
                                      second camera board answers it at 115200 on its USB port;
                                      the firmware saves the network only once it has connected)
  python3 set-wifi.py --restore FILE  write a backup back
  python3 set-wifi.py --self-test     build and re-read an image without touching a board

The password is typed hidden, never printed, and the working files that hold it are deleted.
Backups hold the previous network's password; they stay in ~/.cache/porchlight-wifi/backup (mode 600).
"""
import argparse, getpass, glob, json, os, re, shutil, socket, struct, subprocess, sys, tempfile, time, urllib.request
from pathlib import Path

HOME = Path.home() / '.cache' / 'porchlight-wifi'
VENV = HOME / 'venv'
PY = VENV / 'bin' / 'python'
RESULT = HOME / 'result.json'
DISCOVERY_PORT = 42137
NAMESPACE = 'cat-wifi'


def fail(message):
    print(message)
    sys.exit(1)


def ensure_tools():
    check = [str(PY), '-c', 'import esptool, esp_idf_nvs_partition_gen']
    if PY.exists() and subprocess.run(check, capture_output=True).returncode == 0:
        return
    print('准备烧录工具（只做一次）。')
    HOME.mkdir(parents=True, exist_ok=True)
    subprocess.run([sys.executable, '-m', 'venv', str(VENV)], check=True)
    done = subprocess.run([str(PY), '-m', 'pip', 'install', '-q', 'esptool>=5', 'esp-idf-nvs-partition-gen'], capture_output=True, text=True)
    if done.returncode:
        fail('烧录工具没装上：' + done.stderr.strip().splitlines()[-1])


def find_port(wanted):
    if wanted:
        return wanted
    ports = sorted(set(glob.glob('/dev/cu.usbserial*') + glob.glob('/dev/cu.wchusbserial*') + glob.glob('/dev/cu.SLAB*')))
    if len(ports) == 1:
        return ports[0]
    fail('没找到板子的串口。' if not ports else '有多个串口，用 --port 指定其中一个：' + ' '.join(ports))


def esptool(port, *args):
    done = subprocess.run([str(PY), '-m', 'esptool', '--port', port, '--baud', '115200', *args], capture_output=True, text=True)
    text = done.stdout + done.stderr
    if done.returncode:
        tail = [line for line in text.strip().splitlines() if line.strip()][-2:]
        fail('和板子通信失败：' + ' / '.join(tail))
    return text


def nvs_region(table):
    for at in range(0, len(table) - 31, 32):
        entry = table[at:at + 32]
        if entry[:2] != b'\xaa\x50':
            break
        offset, size = struct.unpack('<II', entry[4:12])
        if entry[2] == 1 and entry[3] == 2:
            return offset, size
    return None


def nvs_strings(image):
    """Every string entry in an NVS image as {namespace: {key: (text, stored_size)}}; later pages win."""
    pages = []
    for at in range(0, len(image) - 4095, 4096):
        page = image[at:at + 4096]
        state, sequence = struct.unpack('<II', page[:8])
        if state != 0xFFFFFFFF:
            pages.append((sequence, page))
    names, found = {}, {}
    for _, page in sorted(pages, key=lambda item: item[0]):
        bitmap, slot = page[32:64], 0
        while slot < 126:
            written = (bitmap[slot // 4] >> ((slot % 4) * 2)) & 3 == 2
            entry = page[64 + slot * 32: 96 + slot * 32]
            if not written:
                slot += 1
                continue
            key = entry[8:24].split(b'\0')[0].decode('ascii', 'replace')
            if entry[0] == 0 and entry[1] == 0x01:
                names[entry[24]] = key
            elif entry[1] == 0x21:
                size = struct.unpack('<H', entry[24:26])[0]
                raw = page[96 + slot * 32: 96 + slot * 32 + size]
                found.setdefault(entry[0], {})[key] = (raw.rstrip(b'\0').decode('utf-8', 'replace'), size)
            slot += max(entry[2], 1)
    return {names.get(index, str(index)): keys for index, keys in found.items()}


def saved_network(image):
    for namespace, keys in nvs_strings(image).items():
        if 'network' in keys:
            try:
                return namespace, json.loads(keys['network'][0]).get('ssid', '')
            except ValueError:
                pass
        if 'ssid' in keys:
            return namespace, keys['ssid'][0]
    return NAMESPACE, ''


def saved_credentials(image):
    for keys in nvs_strings(image).values():
        if 'network' in keys:
            try:
                value = json.loads(keys['network'][0])
                if value.get('ssid'):
                    return value['ssid'], value.get('password', '')
            except ValueError:
                pass
        if keys.get('ssid', ('',))[0]:
            return keys['ssid'][0], keys.get('password', ('',))[0]
    return None


def read_board(port, folder, name, after):
    """MAC, NVS offset, size and image of the board on this port."""
    text = esptool(port, '--after', 'no-reset', 'read-flash', '0x8000', '0x1000', str(folder / f'{name}-table.bin'))
    mac = re.search(r'MAC:\s*([0-9a-f:]{17})', text)
    region = nvs_region((folder / f'{name}-table.bin').read_bytes())
    if not mac or not region:
        fail('没读到板子的身份或存储分区，什么都没改。')
    esptool(port, '--after', after, 'read-flash', hex(region[0]), hex(region[1]), str(folder / f'{name}.bin'))
    return mac.group(1), region[0], region[1], (folder / f'{name}.bin').read_bytes()


def build_image(folder, namespace, ssid, password, size):
    value = json.dumps({'ssid': ssid, 'password': password}, ensure_ascii=False, separators=(',', ':'))
    (folder / 'network.json').write_text(value, encoding='utf-8')
    (folder / 'nvs.csv').write_text(f'key,type,encoding,value\n{namespace},namespace,,\nnetwork,file,string,{folder / "network.json"}\n', encoding='utf-8')
    done = subprocess.run([str(PY), '-m', 'esp_idf_nvs_partition_gen', 'generate', str(folder / 'nvs.csv'), str(folder / 'nvs.bin'), hex(size)], capture_output=True, text=True)
    if done.returncode:
        fail('生成配置失败：' + (done.stderr or done.stdout).strip().splitlines()[-1])
    image = (folder / 'nvs.bin').read_bytes()
    text, stored = nvs_strings(image).get(namespace, {}).get('network', ('', 0))
    if len(image) != size or text != value or stored != len(value.encode('utf-8')) + 1:
        fail('生成的配置读回来和输入不一致，没有写入板子。')
    return folder / 'nvs.bin'


def same_mac(a, b):
    try:
        return [int(part, 16) for part in a.split(':')] == [int(part, 16) for part in b.split(':')]
    except ValueError:
        return False


def is_board(ip, mac):
    try:
        with urllib.request.urlopen(f'http://{ip}/api/device', timeout=4) as reply:
            return same_mac(str(json.loads(reply.read(900)).get('id', '')), mac)
    except (OSError, ValueError):
        return False


def wait_online(mac, seconds):
    listener = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    listener.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    listener.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEPORT, 1)
    listener.bind(('', DISCOVERY_PORT))
    listener.settimeout(0.5)
    end, looked = time.time() + seconds, 0
    try:
        while time.time() < end:
            try:
                data, (ip, _) = listener.recvfrom(256)
                words = data.decode('utf-8', 'replace').split()
                if len(words) == 3 and words[0] == 'CAT-HOME/1' and same_mac(words[2], mac):
                    return ip
            except socket.timeout:
                pass
            if time.time() - looked < 4:
                continue
            looked = time.time()
            table = subprocess.run(['arp', '-an'], capture_output=True, text=True).stdout
            for line in table.splitlines():
                hit = re.search(r'\((\d+\.\d+\.\d+\.\d+)\) at ([0-9a-f:]+)', line)
                if hit and same_mac(hit.group(2), mac):
                    return hit.group(1)
            for name in ('cat-home.local', 'cat-camera-2.local'):
                try:
                    named = subprocess.run(['dscacheutil', '-q', 'host', '-a', 'name', name], capture_output=True, text=True, timeout=4).stdout
                    hit = re.search(r'ip_address: (\d+\.\d+\.\d+\.\d+)', named)
                    if hit and is_board(hit.group(1), mac):
                        return hit.group(1)
                except subprocess.TimeoutExpired:
                    pass
    finally:
        listener.close()
    return None


def firmware_wifi(port, ssid, password, expect):
    import fcntl, select, termios
    fd = os.open(port, os.O_RDWR | os.O_NOCTTY | os.O_NONBLOCK)

    def release():
        for bit in (termios.TIOCM_DTR, termios.TIOCM_RTS):
            fcntl.ioctl(fd, termios.TIOCMBIC, struct.pack('I', bit))

    def ask(command, seconds):
        termios.tcflush(fd, termios.TCIFLUSH)
        os.write(fd, b'\n' + command + b'\n')
        buffer, end = b'', time.time() + seconds
        while time.time() < end:
            ready, _, _ = select.select([fd], [], [], 0.2)
            if not ready:
                continue
            try:
                buffer += os.read(fd, 4096)
            except BlockingIOError:
                continue
            for line in buffer.decode('utf-8', 'replace').split('\n')[:-1]:
                if line.startswith('CAT'):
                    return line.strip()
        return ''

    def network():
        reply = ask(b'network', 3)
        try:
            return json.loads(reply.split(' ', 1)[1]) if reply.startswith('CATNETWORK ') else None
        except ValueError:
            return None

    release()
    settings = termios.tcgetattr(fd)
    settings[0] = settings[1] = settings[3] = 0
    settings[2] = termios.CS8 | termios.CREAD | termios.CLOCAL
    settings[4] = settings[5] = termios.B115200
    termios.tcsetattr(fd, termios.TCSANOW, settings)
    release()
    try:
        now = None
        for _ in range(4):
            now = network()
            if now:
                break
            time.sleep(2)
        if not now:
            fail('这块板子没有回应固件的串口命令，什么都没改。')
        mac = str(now.get('deviceId', ''))
        if expect and not same_mac(expect, mac):
            fail(f'这个串口上的板子是 {mac}，不是要改的 {expect}，什么都没改。')
        print(f'板子 {mac}，现在连着的网络是「{now.get("ssid") or "无"}」。')
        secret = password.encode('utf-8').hex() if password else '-'
        reply = ask(b'wifi ' + ssid.encode('utf-8').hex().encode() + b' ' + secret.encode(), 5)
        if 'accepted' not in reply:
            fail('板子没有接受这个网络：' + (reply.split(' ', 1)[-1] if reply else '没有回应'))
        print('板子已接受，正在连接，最多 60 秒。')
        end = time.time() + 60
        while time.time() < end:
            time.sleep(2)
            now = network()
            if now and now.get('connected') and now.get('ip') not in ('', '0.0.0.0') and now.get('ssid') == ssid:
                print(f'连上了。这块板子的地址是 http://{now["ip"]}')
                report(ok=True, ip=now['ip'], mac=mac)
                return
            if now and now.get('error'):
                print(f'板子报告没连上：{now["error"]}。它没有保存这个网络。')
                report(ok=False, mac=mac)
                return
        print('60 秒内没连上。它没有保存这个网络。')
        report(ok=False, mac=mac)
    finally:
        os.close(fd)


def ask_network():
    while True:
        ssid = input('新 Wi-Fi 的名称（必须有 2.4GHz）：').strip()
        if 1 <= len(ssid.encode('utf-8')) <= 32:
            break
        print('名称要在 1 到 32 个字节之间。')
    while True:
        password = getpass.getpass('密码（输入时不显示；开放网络直接回车）：')
        if password and not 8 <= len(password.encode('utf-8')) <= 63:
            print('密码要在 8 到 63 个字节之间。')
            continue
        if password == getpass.getpass('再输一遍密码：'):
            return ssid, password
        print('两遍不一样，重来。')


def report(**fields):
    HOME.mkdir(parents=True, exist_ok=True)
    RESULT.write_text(json.dumps({**fields, 'at': int(time.time())}))


def self_test():
    ensure_tools()
    folder = Path(tempfile.mkdtemp(prefix='catwifi-'))
    try:
        for ssid, password in (('Home 2.4G', 'pass,word"with\\odd chars'), ('猫窝网络', '12345678'), ('open', '')):
            image = build_image(folder, NAMESPACE, ssid, password, 0x5000).read_bytes()
            assert saved_network(image) == (NAMESPACE, ssid), ssid
        table = b'\xaa\x50\x01\x02' + struct.pack('<II', 0x9000, 0x5000) + b'nvs'.ljust(16, b'\0') + bytes(4)
        assert nvs_region(table + b'\xff' * 32) == (0x9000, 0x5000)
        assert saved_credentials(build_image(folder, NAMESPACE, 'Home 2.4G', 'pass,word"x', 0x5000).read_bytes()) == ('Home 2.4G', 'pass,word"x')
        assert same_mac('1c:db:d4:75:10:ec', '1C:DB:D4:75:10:EC') and same_mac('0:1:2:3:4:5', '00:01:02:03:04:05')
        print('self-test ok')
    finally:
        shutil.rmtree(folder, ignore_errors=True)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--port')
    parser.add_argument('--restore')
    parser.add_argument('--copy-from', help='serial port of a board that already has the network')
    parser.add_argument('--expect', help='only write if the board has this MAC')
    parser.add_argument('--firmware-serial', action='store_true', help="use the board's own wifi serial command instead of flashing")
    parser.add_argument('--self-test', action='store_true')
    args = parser.parse_args()
    if args.self_test:
        return self_test()
    RESULT.unlink(missing_ok=True)
    ensure_tools()
    if args.copy_from and not args.port:
        fail('--copy-from 要和 --port 一起用，--port 是要改的那块板。')
    port = find_port(args.port)
    folder = Path(tempfile.mkdtemp(prefix='catwifi-'))
    os.chmod(folder, 0o700)
    try:
        if args.copy_from:
            print('读取另一块板子存的网络。')
            source_mac, _, _, source = read_board(args.copy_from, folder, 'source', 'hard-reset')
            found = saved_credentials(source)
            if not found:
                fail(f'板子 {source_mac} 里没有存网络，什么都没改。')
            ssid, password = found
            print(f'从板子 {source_mac} 复制网络「{ssid}」。')
        elif not args.restore:
            ssid, password = ask_network()
        if args.firmware_serial:
            if args.restore:
                fail('--firmware-serial 不能和 --restore 一起用。')
            return firmware_wifi(port, ssid, password, args.expect)
        print('读取板子现在的配置。')
        mac, offset, size, old = read_board(port, folder, 'old', 'no-reset')
        if args.expect and not same_mac(args.expect, mac):
            esptool(port, '--after', 'hard-reset', 'read-mac')
            fail(f'这个串口上的板子是 {mac}，不是要改的 {args.expect}，什么都没改。')
        namespace, before = saved_network(old)
        backups = HOME / 'backup'
        backups.mkdir(parents=True, exist_ok=True)
        os.chmod(backups, 0o700)
        backup = backups / f'nvs-{mac.replace(":", "")}-{time.strftime("%Y%m%d-%H%M%S")}.bin'
        backup.write_bytes(old)
        os.chmod(backup, 0o600)
        print(f'板子 {mac}，原来存的网络是「{before or "无"}」。备份在 {backup}')
        if args.restore:
            image = Path(args.restore)
            if image.stat().st_size != size:
                fail('这个备份的大小和板子的分区不一样，什么都没改。')
        else:
            image = build_image(folder, namespace, ssid, password, size)
        esptool(port, '--after', 'hard-reset', 'write-flash', hex(offset), str(image))
        print('已写入，板子正在重启。等它连上网，最多 75 秒。')
        ip = wait_online(mac, 75)
        if ip:
            print(f'连上了。猫窝的地址是 http://{ip}')
            report(ok=True, ip=ip, mac=mac)
        else:
            print('75 秒内没在这台电脑的网络上看到它。常见原因：这个网络没有 2.4GHz、密码不对、电脑连的不是同一个网络。')
            print('可以再运行一次本命令重新输入。')
            report(ok=False, mac=mac)
    finally:
        shutil.rmtree(folder, ignore_errors=True)


if __name__ == '__main__':
    try:
        main()
    except KeyboardInterrupt:
        print('\n已取消。')
