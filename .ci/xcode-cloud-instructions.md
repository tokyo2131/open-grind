# Xcode Cloud Setup Instructions

Xcode Cloud cannot be fully provisioned headlessly via CLI commands because it requires an active Apple Developer account authorization token and web-based OAuth linking to GitHub through App Store Connect. 

To complete the Xcode Cloud configuration:
1. Open the project in Xcode on your local macOS environment.
2. Select **Product > Xcode Cloud > Create Workflow...**
3. Connect your repository (`tokyo2131/open-grind`).
4. Choose the `Open Grind` scheme and configure the action to **Archive** for **TestFlight**.
5. Save and start your first build.
