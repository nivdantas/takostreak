import SwiftUI
#if os(iOS)
import UIKit
#endif

// The app ships on iOS. These shims let the same code typecheck against the
// macOS SDK on machines without Xcode (see scripts/typecheck.sh); on iOS they
// are the real modifiers.

extension View {
    /// Inline navigation titles.
    func inlineTitle() -> some View {
        #if os(iOS)
        navigationBarTitleDisplayMode(.inline)
        #else
        self
        #endif
    }

    /// Large navigation titles.
    func largeTitle() -> some View {
        #if os(iOS)
        navigationBarTitleDisplayMode(.large)
        #else
        self
        #endif
    }

    /// An email field: email keyboard, no autocapitalisation or autocorrection.
    func emailField() -> some View {
        #if os(iOS)
        keyboardType(.emailAddress)
            .textInputAutocapitalization(.never)
            .autocorrectionDisabled()
            .textContentType(.emailAddress)
        #else
        self
        #endif
    }

    /// A number pad.
    func numberField() -> some View {
        #if os(iOS)
        keyboardType(.numberPad)
        #else
        self
        #endif
    }

    /// Plain text with no autocapitalisation, e.g. invite links.
    func plainField() -> some View {
        #if os(iOS)
        textInputAutocapitalization(.never).autocorrectionDisabled()
        #else
        self
        #endif
    }

    /// Grouped lists in the iOS Settings style.
    func groupedList() -> some View {
        #if os(iOS)
        listStyle(.insetGrouped)
        #else
        self
        #endif
    }

    /// Dismisses the keyboard when the user drags the scroll view.
    func dismissKeyboardOnScroll() -> some View {
        #if os(iOS)
        scrollDismissesKeyboard(.interactively)
        #else
        self
        #endif
    }
}

/// Toolbar placements that exist on both platforms.
extension ToolbarItemPlacement {
    static var trailing: ToolbarItemPlacement { .primaryAction }
    static var leading: ToolbarItemPlacement { .cancellationAction }
}

enum Platform {
    /// Opens the system Settings page for this app (notification permissions).
    @MainActor static func openSettings() {
        #if os(iOS)
        if let url = URL(string: UIApplication.openSettingsURLString) {
            UIApplication.shared.open(url)
        }
        #endif
    }
}
