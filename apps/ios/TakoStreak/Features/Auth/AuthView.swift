import AuthenticationServices
import SwiftUI
import TakoKit

struct AuthView: View {
    let session: Session

    @Environment(\.colorScheme) private var colorScheme
    @State private var creatingAccount = false
    @State private var name = ""
    @State private var email = ""
    @State private var password = ""
    @State private var isSubmitting = false
    @State private var appleNonce: String?
    @State private var message: String?
    @FocusState private var focus: Field?

    private enum Field: Hashable { case name, email, password }

    private var cleanEmail: String { email.trimmingCharacters(in: .whitespacesAndNewlines) }
    private var cleanName: String { name.trimmingCharacters(in: .whitespacesAndNewlines) }
    private var canSubmit: Bool {
        !cleanEmail.isEmpty && !password.isEmpty &&
        (!creatingAccount || (!cleanName.isEmpty && (8...72).contains(password.utf16.count)))
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 24) {
                VStack(alignment: .leading, spacing: 12) {
                    Text("tako.")
                        .font(Theme.body(24, relativeTo: .title2).weight(.semibold))
                        .foregroundStyle(Theme.action)
                        .accessibilityLabel("TakoStreak")

                    TakoView(look: PetLook(), mood: focus == .password ? .shy : .idle)
                        .frame(width: 144, height: 122)
                        .frame(maxWidth: .infinity)

                    if creatingAccount {
                        Heading("Meet your", accent: "Tako.")
                    } else {
                        Heading("Welcome", accent: "back.")
                    }
                    Text(creatingAccount
                         ? "Create an account to start growing your first Tako."
                         : "Sign in to see your habits and your Takos.")
                        .font(Theme.body())
                        .foregroundStyle(Theme.textSecondary)
                }

                VStack(spacing: 12) {
                    if creatingAccount {
                        TextField("Name", text: $name)
                            .focused($focus, equals: .name)
                            .submitLabel(.next)
                            .onSubmit { focus = .email }
                            .accountField()
                    }
                    TextField("Email", text: $email)
                        .emailField()
                        .focused($focus, equals: .email)
                        .submitLabel(.next)
                        .onSubmit { focus = .password }
                        .accountField()
                    SecureField("Password", text: $password)
                        .passwordField(isNew: creatingAccount)
                        .focused($focus, equals: .password)
                        .submitLabel(.go)
                        .onSubmit(submit)
                        .accountField()
                    if creatingAccount {
                        Text("Use 8 to 72 characters.")
                            .font(.footnote)
                            .foregroundStyle(Theme.textSecondary)
                            .frame(maxWidth: .infinity, alignment: .leading)
                    }
                }
                .disabled(isSubmitting)

                AccountError(message: message ?? session.message)

                VStack(spacing: 12) {
                    Button(action: submit) {
                        if isSubmitting {
                            ProgressView()
                                .tint(Theme.actionText)
                                .accessibilityLabel("Signing in")
                        } else {
                            Text(creatingAccount ? "Create account" : "Sign in")
                        }
                    }
                    .buttonStyle(.takoWide)
                    .disabled(!canSubmit || isSubmitting)
                    .opacity(canSubmit || isSubmitting ? 1 : 0.55)

                    SignInWithAppleButton(creatingAccount ? .signUp : .signIn, onRequest: prepareApple, onCompletion: completeApple)
                        .signInWithAppleButtonStyle(colorScheme == .dark ? .white : .black)
                        .frame(height: 50)
                        .disabled(isSubmitting)

                    Button(creatingAccount ? "Already have an account? Sign in" : "New to Tako? Create an account") {
                        creatingAccount.toggle()
                        message = nil
                        password = ""
                        focus = nil
                    }
                    .font(Theme.body(15))
                    .foregroundStyle(Theme.action)
                    .padding(.vertical, 8)
                    .disabled(isSubmitting)

                    Link("Privacy policy", destination: session.client.privacyPolicyURL)
                        .font(Theme.body(14, relativeTo: .footnote))
                        .frame(minHeight: 44)
                }
            }
            .frame(maxWidth: 420)
            .padding(24)
            .frame(maxWidth: .infinity)
        }
        .dismissKeyboardOnScroll()
        .background(Theme.background.ignoresSafeArea())
        .tint(Theme.action)
    }

    private func submit() {
        guard canSubmit, !isSubmitting else { return }
        focus = nil
        message = nil
        isSubmitting = true
        Task {
            let signedIn: Bool
            if creatingAccount {
                signedIn = await session.register(name: cleanName, email: cleanEmail, password: password)
            } else {
                signedIn = await session.signIn(email: cleanEmail, password: password)
            }
            if signedIn {
                password = ""
            } else {
                message = session.message
            }
            isSubmitting = false
        }
    }

    private func prepareApple(_ request: ASAuthorizationAppleIDRequest) {
        let nonce = AppleNonce.make()
        appleNonce = nonce
        request.requestedScopes = [.fullName, .email]
        request.nonce = AppleNonce.sha256(nonce)
        focus = nil
        message = nil
        isSubmitting = true
    }

    private func completeApple(_ result: Result<ASAuthorization, Error>) {
        let nonce = appleNonce
        appleNonce = nil

        switch result {
        case .success(let authorization):
            guard let nonce, let credential = authorization.credential as? ASAuthorizationAppleIDCredential,
                  let identityToken = credential.identityToken.flatMap({ String(data: $0, encoding: .utf8) }) else {
                message = "Apple didn't return a sign-in token. Please try again."
                isSubmitting = false
                return
            }
            let authorizationCode = credential.authorizationCode.flatMap { String(data: $0, encoding: .utf8) }
            let givenName = credential.fullName?.givenName
            let familyName = credential.fullName?.familyName
            Task {
                let signedIn = await session.signInWithApple(
                    identityToken: identityToken,
                    authorizationCode: authorizationCode,
                    rawNonce: nonce,
                    givenName: givenName,
                    familyName: familyName
                )
                if !signedIn {
                    message = session.message
                }
                isSubmitting = false
            }
        case .failure(let error):
            if (error as? ASAuthorizationError)?.code != .canceled {
                message = error.localizedDescription
            }
            isSubmitting = false
        }
    }
}

extension APIClient {
    var privacyPolicyURL: URL {
        URL(string: "/privacy", relativeTo: baseURL)!.absoluteURL
    }
}

struct AccountError: View {
    let message: String?

    var body: some View {
        if let message {
            Text(message)
                .font(.footnote)
                .foregroundStyle(Theme.danger)
                .frame(maxWidth: .infinity, alignment: .leading)
        }
    }
}

extension View {
    func passwordField(isNew: Bool = false) -> some View {
        #if os(iOS)
        textContentType(isNew ? .newPassword : .password)
        #else
        self
        #endif
    }

    fileprivate func accountField() -> some View {
        font(Theme.body())
            .foregroundStyle(Theme.text)
            .padding(.horizontal, 14)
            .frame(minHeight: 50)
            .background(Theme.card, in: RoundedRectangle(cornerRadius: 12))
            .overlay(RoundedRectangle(cornerRadius: 12).strokeBorder(Theme.line))
    }
}
