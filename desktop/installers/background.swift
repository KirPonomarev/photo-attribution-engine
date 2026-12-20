import AppKit

// Finder draws the actual application and the Applications alias on this background.
let directory = URL(fileURLWithPath: CommandLine.arguments[1])
let version = CommandLine.arguments[2]
let width = 600, height = 346

for scale in [1, 2] {
    guard let bitmap = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: width * scale,
            pixelsHigh: height * scale, bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true,
            isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0),
          let ctx = NSGraphicsContext(bitmapImageRep: bitmap) else { fatalError("Bitmap unavailable") }
    NSGraphicsContext.saveGraphicsState()
    NSGraphicsContext.current = ctx
    ctx.cgContext.scaleBy(x: CGFloat(scale), y: CGFloat(scale))
    let ink = NSColor(srgbRed: 0.13, green: 0.22, blue: 0.20, alpha: 1)
    let paper = NSColor(srgbRed: 0.95, green: 0.96, blue: 0.94, alpha: 1)
    let accent = NSColor(srgbRed: 0.26, green: 0.46, blue: 0.39, alpha: 1)
    paper.setFill()
    NSRect(x: 0, y: 0, width: 600, height: 346).fill()
    ink.setFill()
    NSRect(x: 0, y: 250, width: 600, height: 96).fill()

    func text(_ s: String, _ bottom: CGFloat, _ font: NSFont, _ color: NSColor) {
        let attr: [NSAttributedString.Key: Any] = [.font: font, .foregroundColor: color]
        let w = s.size(withAttributes: attr).width
        s.draw(at: NSPoint(x: (600 - w) / 2, y: bottom), withAttributes: attr)
    }
    text("Photo Attribution Engine", 292, .systemFont(ofSize: 24, weight: .semibold), .white)
    text("Перетащите приложение в «Программы»", 267, .systemFont(ofSize: 15), paper)
    let arrow = NSBezierPath()
    arrow.lineCapStyle = .round
    arrow.lineJoinStyle = .round
    arrow.lineWidth = 3.5
    arrow.move(to: NSPoint(x: 258, y: 166))
    arrow.line(to: NSPoint(x: 342, y: 166))
    arrow.move(to: NSPoint(x: 329, y: 179))
    arrow.line(to: NSPoint(x: 342, y: 166))
    arrow.line(to: NSPoint(x: 329, y: 153))
    accent.setStroke()
    arrow.stroke()
    text("v\(version)   ·   macOS   /   Apple Silicon", 18,
         .monospacedSystemFont(ofSize: 11, weight: .medium), accent)
    NSGraphicsContext.restoreGraphicsState()
    let file = scale == 1 ? "install.png" : "install@2x.png"
    try bitmap.representation(using: .png, properties: [:])!.write(to: directory.appendingPathComponent(file))
}
