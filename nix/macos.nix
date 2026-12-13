{
  pkgs,
  lib,
  common,
}:
let
  sdk = pkgs.apple-sdk;

  # Xcode 27 iOS signing uses swift-rs re-exports through Rust llvm-objcopy.
  darwinRust = common.rustToolchain.override { extensions = [ "llvm-tools" ]; };
  toolchainInputs =
    builtins.map (input: if input == common.rustToolchain then darwinRust else input) common.cargoInputs
    ++ common.frontendInputs
    ++ common.nativeCcInputs
    ++ [
      pkgs.xcbuild
      pkgs.cctools
      pkgs.rcodesign
      pkgs.zip
    ];

  env = {
    SDKROOT = toString sdk.sdkroot;
    DEVELOPER_DIR = toString sdk;
  };
in
{
  package = common.mkDesktopScript {
    name = "open-grind-build-macos";
    runtimeInputs = toolchainInputs;
    inherit env;
    text = ''
      for tool in hdiutil osascript codesign ditto xcrun assetutil; do
        command -v "$tool" >/dev/null \
          || { echo "FATAL: $tool not found — run xcode-select --install" >&2; exit 1; }
      done

      unset ZIP ZIPOPT "''${!RCODESIGN_@}"
      ${common.freshCheckout}
      bun ci
      bun scripts/package-macos.ts "$@"
    '';
  };

  devShell = pkgs.mkShell (
    common.baseEnv
    // env
    // {
      packages = toolchainInputs ++ [ pkgs.shellcheck ];
      shellHook = ''
        echo "Open Grind dev shell: macOS desktop toolchain."
        echo "  Rust:      $(rustc --version)"
      '';
    }
  );
}
