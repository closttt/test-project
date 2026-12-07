// Виджет macOS «Сегодня» для Таск менеджера: задачи на день, справа приоритет.
// Данные пишет само приложение (desktop/main.cjs) в
//   ~/Library/Application Support/Task Manager Widget/today.json
// — снимок списка, который собирает веб-часть (src/lib/todayTasks.ts → widgetSnapshot).
// Виджет в песочнице: читать этот путь ему разрешает temporary-exception в widget.entitlements.
// Клик по задаче или «+» открывает панель «Сегодня» в приложении (taskmanager://…): печатать
// текст внутри виджетов macOS не позволяет.
import SwiftUI
import WidgetKit

// MARK: - Данные

struct Snapshot: Decodable {
  struct Item: Decodable, Identifiable {
    let id: String
    let title: String
    let priority: Int
    let done: Bool
    let overdue: Bool
  }
  let date: String
  let openCount: Int
  let doneCount: Int
  let tasks: [Item]
}

enum Store {
  /// Настоящий домашний каталог: в песочнице NSHomeDirectory() указывает в контейнер.
  static var file: URL {
    let home = getpwuid(getuid()).flatMap { String(cString: $0.pointee.pw_dir) } ?? NSHomeDirectory()
    return URL(fileURLWithPath: home)
      .appendingPathComponent("Library/Application Support/Task Manager Widget/today.json")
  }

  static func load() -> Snapshot? {
    guard let data = try? Data(contentsOf: file) else { return nil }
    return try? JSONDecoder().decode(Snapshot.self, from: data)
  }

  static func todayString(_ d: Date = .now) -> String {
    let c = Calendar.current.dateComponents([.year, .month, .day], from: d)
    return String(format: "%04d-%02d-%02d", c.year!, c.month!, c.day!)
  }
}

// MARK: - Таймлайн

struct Entry: TimelineEntry {
  let date: Date
  let snapshot: Snapshot?
  let preview: Bool
}

struct Provider: TimelineProvider {
  func placeholder(in context: Context) -> Entry { Entry(date: .now, snapshot: Sample.snapshot, preview: true) }

  func getSnapshot(in context: Context, completion: @escaping (Entry) -> Void) {
    // В галерее виджетов — живые данные, если они есть, иначе пример.
    completion(Entry(date: .now, snapshot: Store.load() ?? (context.isPreview ? Sample.snapshot : nil), preview: context.isPreview))
  }

  func getTimeline(in context: Context, completion: @escaping (Timeline<Entry>) -> Void) {
    // Приложение само просит обновить виджет после каждой правки; это — страховка
    // и смена дня в полночь.
    let now = Date.now
    let midnight = Calendar.current.startOfDay(for: now.addingTimeInterval(86_400))
    let next = min(now.addingTimeInterval(30 * 60), midnight.addingTimeInterval(5))
    completion(Timeline(entries: [Entry(date: now, snapshot: Store.load(), preview: false)], policy: .after(next)))
  }
}

enum Sample {
  static let snapshot = Snapshot(
    date: Store.todayString(), openCount: 3, doneCount: 1,
    tasks: [
      .init(id: "1", title: "Созвон с клиентом", priority: 1, done: false, overdue: false),
      .init(id: "2", title: "Смета по сайту", priority: 2, done: false, overdue: false),
      .init(id: "3", title: "Ответить на почту", priority: 3, done: false, overdue: false),
      .init(id: "4", title: "Оплатить хостинг", priority: 0, done: true, overdue: false),
    ])
}

// MARK: - Вид

enum Palette {
  static let background = Color(red: 0.039, green: 0.039, blue: 0.043)
  static let text = Color(white: 0.96)
  static let muted = Color(white: 0.58)
  static let faint = Color(white: 0.30)
  static let brand = Color(hue: 217 / 360, saturation: 0.91, brightness: 0.96)
  static let risk = Color(hue: 4 / 360, saturation: 0.78, brightness: 0.91)
  static let amber = Color(hue: 38 / 360, saturation: 0.92, brightness: 0.96)

  static func priority(_ p: Int) -> (label: String, color: Color)? {
    switch p {
    case 1: return ("Выс", risk)
    case 2: return ("Ср", amber)
    case 3: return ("Низ", brand)
    default: return nil
    }
  }
}

enum Links {
  static let add = URL(string: "taskmanager://add")!
  static let open = URL(string: "taskmanager://today")!
  static func task(_ id: String) -> URL {
    URL(string: "taskmanager://task/\(id.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed) ?? id)")!
  }
}

struct PriorityChip: View {
  let priority: Int
  var body: some View {
    if let p = Palette.priority(priority) {
      Text(p.label)
        .font(.system(size: 10, weight: .semibold))
        .foregroundStyle(p.color)
        .padding(.horizontal, 6)
        .padding(.vertical, 2)
        .background(p.color.opacity(0.16), in: Capsule())
    } else {
      Text("—")
        .font(.system(size: 10, weight: .medium))
        .foregroundStyle(Palette.faint)
        .padding(.horizontal, 6)
        .padding(.vertical, 2)
        .overlay(Capsule().strokeBorder(Palette.faint, style: StrokeStyle(lineWidth: 1, dash: [2, 2])))
    }
  }
}

struct TaskRow: View {
  let item: Snapshot.Item
  var body: some View {
    HStack(spacing: 8) {
      Image(systemName: item.done ? "checkmark.circle.fill" : "circle")
        .font(.system(size: 13))
        .foregroundStyle(item.done ? Palette.brand.opacity(0.7) : Palette.muted)
      Text(item.title)
        .font(.system(size: 12.5))
        .foregroundStyle(item.done ? Palette.muted : (item.overdue ? Palette.risk : Palette.text))
        .strikethrough(item.done, color: Palette.muted)
        .lineLimit(1)
        .frame(maxWidth: .infinity, alignment: .leading)
      PriorityChip(priority: item.priority)
    }
  }
}

struct TodayView: View {
  @Environment(\.widgetFamily) private var envFamily
  let entry: Entry
  /// Только для рендера превью (Preview.swift): widgetFamily в окружении не записать.
  var familyOverride: WidgetFamily? = nil
  /// ImageRenderer рисует Link заглушкой — в превью ссылки выключены.
  var links = true
  private var family: WidgetFamily { familyOverride ?? envFamily }

  private var limit: Int {
    switch family {
    case .systemSmall: return 4
    case .systemMedium: return 4
    case .systemLarge: return 11
    default: return 11
    }
  }

  var body: some View {
    VStack(alignment: .leading, spacing: 0) {
      header
      Spacer().frame(height: family == .systemSmall ? 8 : 10)
      content
      Spacer(minLength: 0)
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
    .containerBackground(Palette.background, for: .widget)
    .widgetURL(Links.open)
  }

  private var header: some View {
    HStack(alignment: .firstTextBaseline) {
      VStack(alignment: .leading, spacing: 1) {
        Text("Сегодня").font(.system(size: 15, weight: .semibold)).foregroundStyle(Palette.text)
        if let s = entry.snapshot, family != .systemSmall {
          Text("\(s.doneCount) из \(s.openCount + s.doneCount) готово")
            .font(.system(size: 11)).foregroundStyle(Palette.muted)
        }
      }
      Spacer()
      if let s = entry.snapshot, family == .systemSmall {
        Text("\(s.openCount)").font(.system(size: 15, weight: .semibold)).foregroundStyle(Palette.brand)
      } else if links {
        Link(destination: Links.add) { plus }
      } else {
        plus
      }
    }
  }

  private var plus: some View {
    Image(systemName: "plus")
      .font(.system(size: 11, weight: .bold))
      .foregroundStyle(Palette.text)
      .frame(width: 22, height: 22)
      .background(Palette.brand.opacity(0.9), in: Circle())
  }

  @ViewBuilder private var content: some View {
    if let s = entry.snapshot {
      if s.date != Store.todayString() && !entry.preview {
        hint("Откройте Таск менеджер, чтобы обновить список на сегодня")
      } else if s.tasks.isEmpty {
        hint("На сегодня пусто. Нажмите +, чтобы добавить задачу")
      } else {
        VStack(alignment: .leading, spacing: family == .systemSmall ? 6 : 7) {
          ForEach(s.tasks.prefix(limit)) { item in
            if family == .systemSmall || !links {
              TaskRow(item: item)
            } else {
              Link(destination: Links.task(item.id)) { TaskRow(item: item) }
            }
          }
          if s.tasks.count > limit {
            Text("и ещё \(s.tasks.count - limit)").font(.system(size: 11)).foregroundStyle(Palette.muted)
          }
        }
      }
    } else {
      hint("Откройте Таск менеджер и войдите — здесь появятся задачи на сегодня")
    }
  }

  private func hint(_ text: String) -> some View {
    Text(text).font(.system(size: 12)).foregroundStyle(Palette.muted).fixedSize(horizontal: false, vertical: true)
  }
}

// MARK: - Виджет

struct TodayWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "today", provider: Provider()) { entry in
      TodayView(entry: entry)
    }
    .configurationDisplayName("Сегодня")
    .description("Задачи на день из Таск менеджера и их приоритет.")
    .supportedFamilies([.systemSmall, .systemMedium, .systemLarge])
  }
}

#if !RENDER_PREVIEW
@main
struct TodayWidgetBundle: WidgetBundle {
  var body: some Widget { TodayWidget() }
}
#endif
