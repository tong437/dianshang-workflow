import Foundation
import Vision
import CoreML
import ImageIO

struct WordRegion: Encodable {
    let text: String
    let x, y, width, height: Double
}

struct FrameText: Encodable {
    let frame: Int
    let lines: [String]
    let faces: Int?
    let regions: [WordRegion]?
}

let paths = Array(CommandLine.arguments.dropFirst())
var output: [FrameText] = []
for (index, path) in paths.enumerated() {
    let request = VNRecognizeTextRequest()
    if let stages = try? request.supportedComputeStageDevices,
       let cpu = stages[.main]?.first(where: { $0 is MLCPUComputeDevice }) {
        request.setComputeDevice(cpu, for: .main)
    }
    request.recognitionLevel = .accurate
    request.recognitionLanguages = ["zh-Hans", "en-US"]
    request.usesLanguageCorrection = false
    do {
        try VNImageRequestHandler(url: URL(fileURLWithPath: path)).perform([request])
        let observations = (request.results ?? []).sorted {
            $0.boundingBox.midY > $1.boundingBox.midY
        }
        let lines = observations.compactMap { $0.topCandidates(1).first }
          .filter { $0.confidence >= 0.35 }
          .map { $0.string }
        let regions: [WordRegion]? = ProcessInfo.processInfo.environment["PRODUCT_REGIONS"] == "1" ? observations.compactMap {
            guard let candidate = $0.topCandidates(1).first else { return nil }
            let box = $0.boundingBox
            return WordRegion(text: candidate.string, x: box.minX, y: 1 - box.maxY, width: box.width, height: box.height)
        } : nil
        var faces: Int?
        if ProcessInfo.processInfo.environment["PRODUCT_PROFILE"] == "1" {
            let detect = VNDetectFaceRectanglesRequest()
            try? VNImageRequestHandler(url: URL(fileURLWithPath: path)).perform([detect])
            faces = detect.results?.count
        }
        output.append(FrameText(frame: index, lines: Array(lines.prefix(20)), faces: faces, regions: regions))
    } catch {
        fputs("Could not recognize frame \(index): \(error)\n", stderr)
    }
}
guard !output.isEmpty else { exit(1) }
FileHandle.standardOutput.write(try JSONEncoder().encode(output))
