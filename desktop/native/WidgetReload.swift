// Просит macOS перерисовать виджет «Сегодня». Приложение запускает этот бинарь
// (Contents/MacOS/widget-reload) после того, как записало свежий снимок задач.
import Foundation
import WidgetKit

WidgetCenter.shared.reloadTimelines(ofKind: "today")
// Запрос уходит асинхронно — дать ему долететь до системы.
RunLoop.main.run(until: Date().addingTimeInterval(0.5))
