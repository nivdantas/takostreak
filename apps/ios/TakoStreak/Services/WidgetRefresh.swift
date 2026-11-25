import Foundation
#if canImport(WidgetKit)
import WidgetKit
#endif

/// Asks the widgets to redraw after the habits change.
enum WidgetRefresh {
    static func reload() {
        #if canImport(WidgetKit)
        WidgetCenter.shared.reloadAllTimelines()
        #endif
    }
}
