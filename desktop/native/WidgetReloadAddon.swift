// Просит macOS перерисовать виджет «Сегодня» — модуль Node (widget-reload.node), его грузит
// main.cjs после записи свежего снимка задач.
//
// Почему не отдельный бинарь: chronod принимает reloadTimelines только от процесса, чей
// исполняемый файл — главный файл бандла (CFBundleExecutable). Помощник
// Contents/MacOS/widget-reload получал «Resolved bundle path does not match executable» и
// ChronoCoreErrorDomain 27 — виджет обновлялся лишь по своему таймеру (раз в 30 мин и реже).
// Из главного процесса Electron запрос проходит и даже не тратит бюджет обновлений
// (containerApp-ExemptReason).
import WidgetKit

@_cdecl("napi_register_module_v1")
public func register(_ env: napi_env?, _ exports: napi_value?) -> napi_value? {
  var fn: napi_value?
  napi_create_function(env, "reload", 6, { _, _ in
    WidgetCenter.shared.reloadTimelines(ofKind: "today")
    return nil
  }, nil, &fn)
  napi_set_named_property(env, exports, "reload", fn)
  return exports
}
