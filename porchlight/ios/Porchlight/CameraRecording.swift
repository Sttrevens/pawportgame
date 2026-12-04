import Foundation
import AVFoundation
import CoreImage

struct CameraClip: Codable {
    let name: String
    let camera: Int
    let startedAt: Date
    let duration: Double
    let frames: Int
    let bytes: Int
}

// Encodes only received camera frames; their real timing survives slow Wi-Fi.
final class CameraMovie {
    let url: URL
    let camera: Int
    let startedAt: Date
    private let writer: AVAssetWriter
    private let input: AVAssetWriterInput
    private let adaptor: AVAssetWriterInputPixelBufferAdaptor
    private let context = CIContext(options: [.cacheIntermediates: false])
    private let bounds: CGRect
    private var lastTime: Double = -1
    private(set) var frames = 0

    init(url: URL, camera: Int, startedAt: Date, firstFrame: Data) throws {
        guard let image = CIImage(data: firstFrame) else { throw RecordingError.invalidFrame }
        self.url = url; self.camera = camera; self.startedAt = startedAt
        let width = Int(image.extent.width) / 2 * 2, height = Int(image.extent.height) / 2 * 2
        bounds = CGRect(x: 0, y: 0, width: width, height: height)
        writer = try AVAssetWriter(outputURL: url, fileType: .mp4)
        writer.shouldOptimizeForNetworkUse = true
        input = AVAssetWriterInput(mediaType: .video, outputSettings: [
            AVVideoCodecKey: AVVideoCodecType.h264, AVVideoWidthKey: width, AVVideoHeightKey: height,
            AVVideoCompressionPropertiesKey: [AVVideoAverageBitRateKey: max(800_000, width * height * 6), AVVideoMaxKeyFrameIntervalKey: 12]
        ])
        input.expectsMediaDataInRealTime = true
        adaptor = AVAssetWriterInputPixelBufferAdaptor(assetWriterInput: input, sourcePixelBufferAttributes: [
            kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA,
            kCVPixelBufferWidthKey as String: width, kCVPixelBufferHeightKey as String: height,
            kCVPixelBufferIOSurfacePropertiesKey as String: [:]
        ])
        guard writer.canAdd(input) else { throw RecordingError.encoding }
        writer.add(input)
        guard writer.startWriting() else { throw writer.error ?? RecordingError.encoding }
        writer.startSession(atSourceTime: .zero)
    }

    func append(_ data: Data, at seconds: Double) throws {
        guard writer.status == .writing else { throw writer.error ?? RecordingError.encoding }
        guard input.isReadyForMoreMediaData else { return }
        guard var image = CIImage(data: data), let pool = adaptor.pixelBufferPool else { throw RecordingError.invalidFrame }
        // The inside camera is mounted upside down, matching the app's preview.
        if camera == 2 { image = image.transformed(by: CGAffineTransform(translationX: image.extent.width, y: image.extent.height).scaledBy(x: -1, y: -1)) }
        var buffer: CVPixelBuffer?
        guard CVPixelBufferPoolCreatePixelBuffer(nil, pool, &buffer) == kCVReturnSuccess, let buffer else { throw RecordingError.encoding }
        context.render(image, to: buffer, bounds: bounds, colorSpace: CGColorSpaceCreateDeviceRGB())
        let time = max(lastTime + 0.001, seconds)
        guard adaptor.append(buffer, withPresentationTime: CMTime(seconds: time, preferredTimescale: 600)) else { throw writer.error ?? RecordingError.encoding }
        lastTime = time; frames += 1
    }

    func finish(at seconds: Double) async throws -> CameraClip {
        guard frames > 0 else { writer.cancelWriting(); try? FileManager.default.removeItem(at: url); throw RecordingError.noFrames }
        guard writer.status == .writing else { throw writer.error ?? RecordingError.encoding }
        let duration = max(lastTime + 0.04, seconds)
        writer.endSession(atSourceTime: CMTime(seconds: duration, preferredTimescale: 600))
        input.markAsFinished()
        await writer.finishWriting()
        guard writer.status == .completed else { throw writer.error ?? RecordingError.encoding }
        let bytes = (try url.resourceValues(forKeys: [.fileSizeKey])).fileSize ?? 0
        let clip = CameraClip(name: url.lastPathComponent, camera: camera, startedAt: startedAt, duration: duration, frames: frames, bytes: bytes)
        try JSONEncoder().encode(clip).write(to: url.deletingPathExtension().appendingPathExtension("json"), options: .atomic)
        return clip
    }
}

enum RecordingError: LocalizedError {
    case invalidFrame, encoding, noFrames, busy
    var errorDescription: String? {
        switch self {
        case .invalidFrame: return "The camera did not return a readable picture."
        case .encoding: return "The video could not be saved. Check free storage."
        case .noFrames: return "No camera frames arrived, so no video was created."
        case .busy: return "Finish saving the current recording first."
        }
    }
}

@MainActor
final class CameraRecordings {
    private final class Stream {
        let camera: Int, source: URL, file: URL
        var movie: CameraMovie?
        var firstTick: Double?
        var latest: (data: Data, tick: Double)?
        var error = ""
        var task: Task<Void, Never>?
        init(camera: Int, source: URL, file: URL) { self.camera = camera; self.source = source; self.file = file }
    }
    let folder: URL
    private let session: URLSession
    private var streams: [Stream] = []
    private var startTick = 0.0
    private(set) var active = false
    private(set) var saving = false
    private var lastError = ""

    init(folder: URL, session: URLSession) { self.folder = folder; self.session = session }

    func start(sources: [(Int, URL)]) throws {
        guard !active && !saving else { throw RecordingError.busy }
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        let date = Date(), formatter = DateFormatter()
        formatter.locale = Locale(identifier: "en_US_POSIX"); formatter.dateFormat = "yyyy-MM-dd_HH-mm-ss-SSS"
        let prefix = "Pawport_" + formatter.string(from: date)
        streams = sources.map { camera, url in Stream(camera: camera, source: url, file: folder.appendingPathComponent(prefix + (camera == 1 ? "_bowl.mp4" : "_inside.mp4"))) }
        startTick = ProcessInfo.processInfo.systemUptime; lastError = ""; active = true
        for stream in streams {
            stream.task = Task { [weak self] in
                guard let self else { return }
                while self.active && !Task.isCancelled {
                    do {
                        var request = URLRequest(url: stream.source)
                        request.cachePolicy = .reloadIgnoringLocalCacheData
                        request.timeoutInterval = 10
                        let (data, response) = try await self.session.data(for: request)
                        guard !Task.isCancelled else { break }
                        guard (response as? HTTPURLResponse)?.statusCode == 200 else { throw RecordingError.invalidFrame }
                        let tick = ProcessInfo.processInfo.systemUptime
                        if stream.movie == nil {
                            stream.movie = try CameraMovie(url: stream.file, camera: stream.camera, startedAt: Date(), firstFrame: data)
                            stream.firstTick = tick
                        }
                        try stream.movie!.append(data, at: tick - stream.firstTick!)
                        stream.latest = (data, tick); stream.error = ""
                    } catch {
                        if Task.isCancelled { break }
                        stream.error = error.localizedDescription
                    }
                    try? await Task.sleep(nanoseconds: 250_000_000)
                }
            }
        }
    }

    func cachedFrame(for url: URL) -> Data? {
        guard active, let latest = streams.first(where: { $0.source == url })?.latest,
              ProcessInfo.processInfo.systemUptime - latest.tick < 2 else { return nil }
        return latest.data
    }
    func isCapturing(_ url: URL) -> Bool { active && streams.contains(where: { $0.source == url }) }

    func stop() async {
        guard active && !saving else { return }
        active = false; saving = true
        let endTick = ProcessInfo.processInfo.systemUptime
        for stream in streams { stream.task?.cancel() }
        for stream in streams {
            await stream.task?.value
            do {
                if let movie = stream.movie, let first = stream.firstTick { _ = try await movie.finish(at: endTick - first) }
                else { throw RecordingError.noFrames }
            } catch { stream.error = error.localizedDescription; lastError += (stream.camera == 1 ? "Bowl: " : "Inside: ") + error.localizedDescription + " " }
        }
        saving = false
    }

    func status() -> [String: Any] {
        let files = (try? FileManager.default.contentsOfDirectory(at: folder, includingPropertiesForKeys: nil)) ?? []
        let clips = files.filter { $0.pathExtension == "json" }.compactMap { url -> CameraClip? in
            guard let data = try? Data(contentsOf: url), let clip = try? JSONDecoder().decode(CameraClip.self, from: data),
                  FileManager.default.fileExists(atPath: folder.appendingPathComponent(clip.name).path) else { return nil }
            return clip
        }.sorted { $0.startedAt > $1.startedAt }
        return ["active": active, "saving": saving, "elapsed": active ? ProcessInfo.processInfo.systemUptime - startTick : 0, "error": lastError,
                "streams": streams.map { ["camera": $0.camera, "frames": $0.movie?.frames ?? 0, "error": $0.error] as [String: Any] },
                "clips": clips.map { ["name": $0.name, "camera": $0.camera, "duration": $0.duration, "frames": $0.frames, "bytes": $0.bytes] as [String: Any] }]
    }

    func file(named name: String) throws -> URL {
        guard name == (name as NSString).lastPathComponent, name.hasSuffix(".mp4") else { throw URLError(.badURL) }
        let url = folder.appendingPathComponent(name)
        guard FileManager.default.fileExists(atPath: url.path) else { throw CocoaError(.fileNoSuchFile) }
        return url
    }
}
