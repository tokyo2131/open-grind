{
  pkgs,
  lib,
  common,
}:
let
  sdk = pkgs.apple-sdk;

  toolchainInputs =
    common.cargoInputs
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
      # Xcode 27 internalizes Swift @_cdecl exports. The patched swift-rs
      # restores them with the objcopy from the selected Rust toolchain.
      packages = builtins.filter (input: input != common.rustToolchain) toolchainInputs ++ [
        (common.rustToolchain.override { extensions = [ "llvm-tools" ]; })
        pkgs.shellcheck
      ];
      shellHook = ''
        echo "Open Grind dev shell: macOS desktop toolchain."
        echo "  Rust:      $(rustc --version)"
      '';
    }
  );
}
