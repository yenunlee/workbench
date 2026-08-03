module.exports = {
  packagerConfig: {
    asar: {
      // Sharp and its platform-specific libvips binaries must remain real files.
      unpackDir: '{node_modules/sharp,node_modules/@img}',
    },
    name: 'Workbench',
    icon: 'assets/workbench2.icns',
    appBundleId: 'dev.local.workbench',
    appCategoryType: 'public.app-category.developer-tools',
    // The Vite plugin bundles application code and normally excludes node_modules.
    // Keep Sharp's small runtime dependency closure because it provides the
    // contextual, high-resolution figure cropper in the main process.
    ignore: (file) => {
      if (!file) return false;
      const includedRoots = [
        '/.vite',
        '/node_modules/sharp',
        '/node_modules/@img',
        '/node_modules/detect-libc',
        '/node_modules/semver',
      ];
      return !includedRoots.some((root) =>
        file === root || file.startsWith(`${root}/`) || root.startsWith(`${file}/`),
      );
    },
  },
  makers: [
    {
      name: '@electron-forge/maker-zip',
      platforms: ['darwin'],
    },
  ],
  plugins: [
    {
      name: '@electron-forge/plugin-vite',
      config: {
        build: [
          {
            entry: 'src/main/main.ts',
            config: 'vite.main.config.mjs',
          },
          {
            entry: 'src/preload/preload.ts',
            config: 'vite.preload.config.mjs',
          },
        ],
        renderer: [
          {
            name: 'main_window',
            config: 'vite.renderer.config.mjs',
          },
        ],
      },
    },
  ],
};
