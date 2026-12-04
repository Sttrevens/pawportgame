import Foundation
import AVFoundation

// Compile with CameraRecording.swift on macOS; uses bundled JPEG fixtures only.
@main struct RecordingCheck {
    static func main() async throws {
        let root = URL(fileURLWithPath: CommandLine.arguments[1])
        let output = URL(fileURLWithPath: CommandLine.arguments[2])
        try FileManager.default.createDirectory(at: output, withIntermediateDirectories: true)
        let first = try Data(contentsOf: root.appendingPathComponent("bridge/frames/c1-on-empty.jpg"))
        let next = try Data(contentsOf: root.appendingPathComponent("bridge/frames/c1-on-guest.jpg"))
        for camera in [1, 2] {
            let movie = try CameraMovie(url: output.appendingPathComponent("timing-\(camera).mp4"), camera: camera, startedAt: Date(), firstFrame: first)
            for (time, data) in [(0.0, first), (0.8, next), (2.4, first)] {
                try movie.append(data, at: time)
                try await Task.sleep(nanoseconds: 100_000_000)
            }
            let clip = try await movie.finish(at: 3.0)
            precondition(clip.frames == 3 && clip.bytes > 0)
            let asset = AVURLAsset(url: movie.url)
            let duration = try await asset.load(.duration).seconds
            let tracks = try await asset.loadTracks(withMediaType: .video)
            precondition(abs(duration - 3.0) < 0.1 && tracks.count == 1)
            print("Camera \(camera): playable MP4, \(clip.frames) frames, \(duration)s")
        }
        do {
            _ = try CameraMovie(url: output.appendingPathComponent("invalid.mp4"), camera: 1, startedAt: Date(), firstFrame: Data("not jpeg".utf8))
            preconditionFailure("Invalid frame accepted")
        } catch RecordingError.invalidFrame { print("Invalid JPEG rejected") }
        let empty = try CameraMovie(url: output.appendingPathComponent("empty.mp4"), camera: 1, startedAt: Date(), firstFrame: first)
        do { _ = try await empty.finish(at: 1); preconditionFailure("Empty recording accepted") }
        catch RecordingError.noFrames { precondition(!FileManager.default.fileExists(atPath: empty.url.path)); print("Empty take is not listed as a saved video") }
    }
}
