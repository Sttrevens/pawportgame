import UIKit
import WebKit

@main
final class AppDelegate: UIResponder, UIApplicationDelegate {
    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil) -> Bool {
        #if DEBUG
        print("Porchlight: application started")
        #endif
        return true
    }
    func application(_ application: UIApplication, configurationForConnecting session: UISceneSession, options: UIScene.ConnectionOptions) -> UISceneConfiguration {
        let configuration = UISceneConfiguration(name: "Porchlight", sessionRole: session.role)
        configuration.delegateClass = SceneDelegate.self
        configuration.sceneClass = UIWindowScene.self
        return configuration
    }
}

final class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?
    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options: UIScene.ConnectionOptions) {
        #if DEBUG
        print("Porchlight: scene connected")
        #endif
        guard let scene = scene as? UIWindowScene else { return }
        let window = UIWindow(windowScene: scene)
        window.rootViewController = GameController()
        self.window = window
        window.makeKeyAndVisible()
    }
    func sceneWillResignActive(_ scene: UIScene) {
        (window?.rootViewController as? GameController)?.saveBeforeBackground()
    }
    func sceneDidEnterBackground(_ scene: UIScene) {
        (window?.rootViewController as? GameController)?.finishRecordingInBackground()
    }
}

final class BundleAssets: NSObject, WKURLSchemeHandler {
    private let root = Bundle.main.url(forResource: "Web", withExtension: nil)!.standardizedFileURL
    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        guard let url = task.request.url else { return }
        let name = url.path == "/" ? "index.html" : String(url.path.dropFirst())
        let file = root.appendingPathComponent(name).standardizedFileURL
        let rootPath = root.path.hasSuffix("/") ? String(root.path.dropLast()) : root.path
        guard file.path.hasPrefix(rootPath + "/"), let data = try? Data(contentsOf: file) else {
            #if DEBUG
            print("Porchlight asset unavailable: \(file.path), root: \(rootPath)")
            #endif
            task.didFailWithError(URLError(.fileDoesNotExist)); return
        }
        let types = ["html": "text/html", "js": "text/javascript", "css": "text/css", "woff2": "font/woff2", "jpg": "image/jpeg", "png": "image/png", "svg": "image/svg+xml"]
        let mime = types[file.pathExtension] ?? "application/octet-stream"
        let response = HTTPURLResponse(url: url, statusCode: 200, httpVersion: "HTTP/1.1", headerFields: ["Content-Type": mime, "Access-Control-Allow-Origin": "*"])!
        task.didReceive(response); task.didReceive(data); task.didFinish()
    }
    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {}
}

final class GameController: UIViewController, WKScriptMessageHandlerWithReply, WKNavigationDelegate {
    private var web: WKWebView!
    private let assets = BundleAssets()
    private let storage = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appendingPathComponent("Porchlight", isDirectory: true)
    private let session: URLSession = {
        let config = URLSessionConfiguration.ephemeral
        config.timeoutIntervalForRequest = 5
        config.timeoutIntervalForResource = 12
        return URLSession(configuration: config)
    }()
    private lazy var recordings = CameraRecordings(folder: FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0].appendingPathComponent("Recordings"), session: session)
    override var prefersStatusBarHidden: Bool { true }
    override var supportedInterfaceOrientations: UIInterfaceOrientationMask { .landscape }
    override func viewDidLoad() {
        super.viewDidLoad()
        #if DEBUG
        print("Porchlight: loading bundled game")
        #endif
        view.backgroundColor = UIColor(red: 0.165, green: 0.141, blue: 0.188, alpha: 1)
        let config = WKWebViewConfiguration()
        config.setURLSchemeHandler(assets, forURLScheme: "porchlight")
        config.userContentController.addScriptMessageHandler(self, contentWorld: .page, name: "porchlight")
        config.allowsInlineMediaPlayback = true
        config.mediaTypesRequiringUserActionForPlayback = []
        config.userContentController.addUserScript(WKUserScript(source: "window.__porchlightErrors=[]; addEventListener('error',e=>window.__porchlightErrors.push(e.message||'Asset load failed')); addEventListener('unhandledrejection',e=>window.__porchlightErrors.push(String(e.reason)));", injectionTime: .atDocumentStart, forMainFrameOnly: true))
        web = WKWebView(frame: .zero, configuration: config)
        web.isOpaque = false; web.backgroundColor = view.backgroundColor
        web.scrollView.bounces = false
        web.scrollView.contentInsetAdjustmentBehavior = .never
        web.navigationDelegate = self
        #if DEBUG
        web.isInspectable = true
        #endif
        web.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(web)
        NSLayoutConstraint.activate([
            web.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            web.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            web.topAnchor.constraint(equalTo: view.topAnchor),
            web.bottomAnchor.constraint(equalTo: view.bottomAnchor)
        ])
        web.load(URLRequest(url: URL(string: "porchlight://localhost/index.html")!))
    }
    func saveBeforeBackground() { web?.evaluateJavaScript("dispatchEvent(new Event('pagehide'))") }
    func finishRecordingInBackground() {
        guard recordings.active || recordings.saving else { return }
        var token = UIBackgroundTaskIdentifier.invalid
        token = UIApplication.shared.beginBackgroundTask { UIApplication.shared.endBackgroundTask(token); token = .invalid }
        Task { @MainActor in
            await recordings.stop()
            while recordings.saving { try? await Task.sleep(nanoseconds: 100_000_000) }
            UIApplication.shared.isIdleTimerDisabled = false
            if token != .invalid { UIApplication.shared.endBackgroundTask(token) }
        }
    }
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { webView.reload() }
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        decisionHandler(action.request.url?.scheme == "porchlight" ? .allow : .cancel)
    }
    private func localURL(_ value: String) -> URL? {
        guard let url = URL(string: value), url.scheme == "http", let host = url.host, url.user == nil, url.password == nil else { return nil }
        let parts = host.split(separator: ".").compactMap { Int($0) }
        let privateIP = parts.count == 4 && parts.allSatisfy { (0...255).contains($0) } && (parts[0] == 10 || (parts[0] == 192 && parts[1] == 168) || (parts[0] == 172 && (16...31).contains(parts[1])) || (parts[0] == 169 && parts[1] == 254))
        return privateIP || host.hasSuffix(".local") ? url : nil
    }
    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage, replyHandler: @escaping (Any?, String?) -> Void) {
        guard message.frameInfo.isMainFrame, message.frameInfo.securityOrigin.protocol == "porchlight", let body = message.body as? [String: Any], let action = body["action"] as? String else { replyHandler(nil, "Invalid app request"); return }
        Task { @MainActor in
            do {
                if action == "read" || action == "write" {
                    guard let key = body["key"] as? String, ["care", "connection"].contains(key) else { throw URLError(.badURL) }
                    let file = storage.appendingPathComponent(key + ".json")
                    if action == "read" {
                        if FileManager.default.fileExists(atPath: file.path) { replyHandler(try String(contentsOf: file, encoding: .utf8), nil) }
                        else { replyHandler("", nil) }
                    } else {
                        guard let value = body["value"] as? String else { throw URLError(.badServerResponse) }
                        try FileManager.default.createDirectory(at: storage, withIntermediateDirectories: true)
                        try Data(value.utf8).write(to: file, options: .atomic)
                        replyHandler(true, nil)
                    }
                } else if action == "recordings" {
                    switch body["operation"] as? String {
                    case "start":
                        guard let raw = body["sources"] as? [[String: Any]], !raw.isEmpty, raw.count <= 2 else { throw URLError(.badURL) }
                        let sources = try raw.map { source -> (Int, URL) in
                            guard let camera = source["camera"] as? Int, [1, 2].contains(camera),
                                  let value = source["url"] as? String, let url = localURL(value), url.path == "/api/camera/capture" else { throw URLError(.badURL) }
                            return (camera, url)
                        }
                        try recordings.start(sources: sources)
                        UIApplication.shared.isIdleTimerDisabled = true
                    case "stop":
                        await recordings.stop()
                        UIApplication.shared.isIdleTimerDisabled = false
                    case "share":
                        guard !recordings.active && !recordings.saving, let name = body["name"] as? String else { throw RecordingError.busy }
                        let share = UIActivityViewController(activityItems: [try recordings.file(named: name)], applicationActivities: nil)
                        share.popoverPresentationController?.sourceView = view
                        share.popoverPresentationController?.sourceRect = CGRect(x: view.bounds.midX, y: view.bounds.midY, width: 1, height: 1)
                        present(share, animated: true)
                    case "status": break
                    default: throw URLError(.badURL)
                    }
                    replyHandler(recordings.status(), nil)
                } else if action == "request" {
                    guard let value = body["url"] as? String, let url = localURL(value) else { throw URLError(.badURL) }
                    var request = URLRequest(url: url)
                    request.httpMethod = body["method"] as? String ?? "GET"
                    if request.httpMethod == "GET", recordings.isCapturing(url) {
                        if let data = recordings.cachedFrame(for: url) {
                            replyHandler(["status": 200, "contentType": "image/jpeg", "base64": data.base64EncodedString()], nil)
                        } else {
                            replyHandler(["status": 503, "contentType": "application/json", "base64": Data("{}".utf8).base64EncodedString()], nil)
                        }
                        return
                    }
                    if request.httpMethod != "GET" {
                        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
                        request.setValue("1", forHTTPHeaderField: "X-Cat-Home")
                        request.httpBody = Data((body["body"] as? String ?? "{}").utf8)
                    }
                    let (data, response) = try await session.data(for: request)
                    guard let response = response as? HTTPURLResponse else { throw URLError(.badServerResponse) }
                    replyHandler(["status": response.statusCode, "contentType": response.mimeType ?? "application/octet-stream", "base64": data.base64EncodedString()], nil)
                } else { replyHandler(nil, "Unknown app request") }
            } catch { replyHandler(nil, error.localizedDescription) }
        }
    }
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        #if DEBUG
        print("Porchlight: game document loaded")
        for delay in [3.0, 10.0, 20.0] { DispatchQueue.main.asyncAfter(deadline: .now() + delay) { [weak self] in self?.captureDiagnostics() } }
        #endif
    }
    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        #if DEBUG
        print("Porchlight navigation failed: \(error)")
        #endif
    }
    #if DEBUG
    private func captureDiagnostics() {
        let documents = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
        web.evaluateJavaScript("JSON.stringify({ready:!!window.porchlight,errors:window.__porchlightErrors,viewport:[innerWidth,innerHeight],layout:Object.fromEntries(['stage','scene','interface-frame','interface','today','finder','foods','nav-link'].map(id=>[id,document.getElementById(id).getBoundingClientRect().toJSON()])),today:document.getElementById('today-status')?.textContent,mode:document.getElementById('link-word')?.textContent,hearts:document.getElementById('hearts')?.textContent,buttons:document.querySelectorAll('button').length})") { result, _ in
            if let value = result as? String { try? Data(value.utf8).write(to: documents.appendingPathComponent("launch-check.json"), options: .atomic) }
        }
        web.takeSnapshot(with: nil) { image, _ in
            if let data = image?.pngData() { try? data.write(to: documents.appendingPathComponent("launch-preview.png"), options: .atomic) }
        }
    }
    #endif
}
