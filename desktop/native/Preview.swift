// Только для проверки вида без установки: рендерит виджет в PNG (scripts/build-widget.mjs --preview).
import AppKit
import SwiftUI
import WidgetKit

@main
struct Preview {
  @MainActor static func main() {
    let out = CommandLine.arguments.dropFirst().first ?? "."
    let sizes: [(String, WidgetFamily, CGSize)] = [
      ("small", .systemSmall, CGSize(width: 170, height: 170)),
      ("medium", .systemMedium, CGSize(width: 364, height: 170)),
      ("large", .systemLarge, CGSize(width: 364, height: 382)),
    ]
    for (name, family, size) in sizes {
      let view = TodayView(entry: Entry(date: .now, snapshot: Store.load() ?? Sample.snapshot, preview: true), familyOverride: family, links: false)
        .padding(16)
        .frame(width: size.width, height: size.height)
        .background(Palette.background)
        .clipShape(RoundedRectangle(cornerRadius: 22, style: .continuous))
      let r = ImageRenderer(content: view)
      r.scale = 2
      if let img = r.nsImage, let tiff = img.tiffRepresentation, let rep = NSBitmapImageRep(data: tiff),
         let png = rep.representation(using: .png, properties: [:]) {
        try? png.write(to: URL(fileURLWithPath: "\(out)/widget-\(name).png"))
      }
    }
  }
}
