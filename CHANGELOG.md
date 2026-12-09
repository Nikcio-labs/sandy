# Changelog

## [0.7.2](https://github.com/Nikcio-labs/sandy/compare/v0.7.1...v0.7.2) (2026-12-09)


### Bug Fixes

* **dashboard:** show one spinner in the pressed start/stop/restart button ([#120](https://github.com/Nikcio-labs/sandy/issues/120)) ([6dd97ad](https://github.com/Nikcio-labs/sandy/commit/6dd97ad863758e1f1f6518b0aeb98830d5b424e2))
* keep user input from escaping its CLI and environment-file parameter ([#116](https://github.com/Nikcio-labs/sandy/issues/116)) ([da33c9c](https://github.com/Nikcio-labs/sandy/commit/da33c9c0422a67ddc6319dea50b23e782e1952f8))
* refresh the templates list when the wizard saves a template ([#119](https://github.com/Nikcio-labs/sandy/issues/119)) ([3284d3e](https://github.com/Nikcio-labs/sandy/commit/3284d3ee95440e0bb3028461a80e44131764ff37))

## [0.7.1](https://github.com/Nikcio-labs/sandy/compare/v0.7.0...v0.7.1) (2026-12-09)


### Bug Fixes

* redact sensitive values from diagnostic logging ([#111](https://github.com/Nikcio-labs/sandy/issues/111)) ([f3ccba3](https://github.com/Nikcio-labs/sandy/commit/f3ccba3a698a969ba1a9c10311c19e74919a2622))

## [0.7.0](https://github.com/Nikcio-labs/sandy/compare/v0.6.0...v0.7.0) (2026-11-15)


### Features

* upgrade built-in template records to v3 and flag incompatible templates ([#99](https://github.com/Nikcio-labs/sandy/issues/99)) ([ca38c2d](https://github.com/Nikcio-labs/sandy/commit/ca38c2d9fdc14df72913fa8bdbf5c1e9674026fb))

## [0.6.0](https://github.com/Nikcio-labs/sandy/compare/v0.5.0...v0.6.0) (2026-11-15)


### Features

* render the update changelog as markdown in a dialog ([#98](https://github.com/Nikcio-labs/sandy/issues/98)) ([615d7f5](https://github.com/Nikcio-labs/sandy/commit/615d7f5a83946f5f79a3b0f495637788b1993f62))
* treat built-in agents as published v3 workloads (sbx v0.51.0) ([#94](https://github.com/Nikcio-labs/sandy/issues/94)) ([8d45717](https://github.com/Nikcio-labs/sandy/commit/8d45717d8a4579ad6e9f23f89a6d5540708099fa))


### Bug Fixes

* list manually edited templates instead of warning they are unreadable ([#96](https://github.com/Nikcio-labs/sandy/issues/96)) ([0db0306](https://github.com/Nikcio-labs/sandy/commit/0db03066902c943d569f67c1511114f6b8253e5a))

## [0.5.0](https://github.com/Nikcio-labs/sandy/compare/v0.4.1...v0.5.0) (2026-11-14)


### Features

* add a secrets pane to settings ([#81](https://github.com/Nikcio-labs/sandy/issues/81)) ([1503152](https://github.com/Nikcio-labs/sandy/commit/15031526c63ae6cbe405617315891f8af2b00761))
* delete a sandbox with a confirm dialog ([#80](https://github.com/Nikcio-labs/sandy/issues/80)) ([43a17c1](https://github.com/Nikcio-labs/sandy/commit/43a17c16d8d4b8ac1810877ba79ed4dee42f2c87))


### Bug Fixes

* align vite alias with vite-plus-core 1.6.0 ([#93](https://github.com/Nikcio-labs/sandy/issues/93)) ([e4b4d1d](https://github.com/Nikcio-labs/sandy/commit/e4b4d1d6dc1a2b242761fbae07bbb17219d034fa))

## [0.4.1](https://github.com/Nikcio-labs/sandy/compare/v0.4.0...v0.4.1) (2026-10-29)


### Bug Fixes

* **ci:** match the linux arm64 appimage name in the updater manifest ([#82](https://github.com/Nikcio-labs/sandy/issues/82)) ([4101ac9](https://github.com/Nikcio-labs/sandy/commit/4101ac9def60006845341bc8d2bbdec9368d8eb0))

## [0.4.0](https://github.com/Nikcio-labs/sandy/compare/v0.3.3...v0.4.0) (2026-10-29)


### Features

* move template details into a clickable detail pane ([#70](https://github.com/Nikcio-labs/sandy/issues/70)) ([b5e38bf](https://github.com/Nikcio-labs/sandy/commit/b5e38bf3045615a0ad7ef010b7b447fb307e98da))
* refresh the app design with global styles and shared components ([#61](https://github.com/Nikcio-labs/sandy/issues/61)) ([1158b4d](https://github.com/Nikcio-labs/sandy/commit/1158b4df138df6d5cc319305516f55994091dda8))


### Bug Fixes

* cache the built-in agents with the discovery catalog ([#71](https://github.com/Nikcio-labs/sandy/issues/71)) ([35b5b8e](https://github.com/Nikcio-labs/sandy/commit/35b5b8ec254b893bc8ebb13e716f2f75c3feb66b))
* center the logo on the main window boot screen ([#74](https://github.com/Nikcio-labs/sandy/issues/74)) ([86d12fa](https://github.com/Nikcio-labs/sandy/commit/86d12fa3938f4b6ed50a92507b1a408e93dc40e8))
* highlight the whole search bar on focus ([#67](https://github.com/Nikcio-labs/sandy/issues/67)) ([1f192a0](https://github.com/Nikcio-labs/sandy/commit/1f192a0e44e33e84912623f244037799c574d118))
* scroll to each create-wizard step and pin the close button clear of the scrollbar ([#63](https://github.com/Nikcio-labs/sandy/issues/63)) ([3c3e973](https://github.com/Nikcio-labs/sandy/commit/3c3e97391b1a38e2adacd3820828a660a928bedc))
* simplify OpenCode SSH host step in connect dialog ([#77](https://github.com/Nikcio-labs/sandy/issues/77)) ([ee3dfe1](https://github.com/Nikcio-labs/sandy/commit/ee3dfe1a18bb2dd4b47ebffdce91bf8cb6930dcd))
* stop field selects from cropping their option text ([#68](https://github.com/Nikcio-labs/sandy/issues/68)) ([b7ff9a3](https://github.com/Nikcio-labs/sandy/commit/b7ff9a30d14677b43ca8feb616234317ecb9aec8))
* style inline code in the connect dialog steps ([#78](https://github.com/Nikcio-labs/sandy/issues/78)) ([bdc750d](https://github.com/Nikcio-labs/sandy/commit/bdc750dbff76b362fc5cf01d4d6b47890211e17c))

## [0.3.3](https://github.com/Nikcio-labs/sandy/compare/v0.3.2...v0.3.3) (2026-10-25)


### Bug Fixes

* change bundle identifier to avoid macOS .app conflict ([#59](https://github.com/Nikcio-labs/sandy/issues/59)) ([e043f7b](https://github.com/Nikcio-labs/sandy/commit/e043f7b306c15fedb0cbaea05678a1cc01e138d7))
* **ci:** give the Store build its own runner and stop uploading stale bundles ([#60](https://github.com/Nikcio-labs/sandy/issues/60)) ([f12a30e](https://github.com/Nikcio-labs/sandy/commit/f12a30e5b44dd38176fe6a450bd209005a31d997))
* keep the log plugin's prose prefix out of the diagnostic file ([#57](https://github.com/Nikcio-labs/sandy/issues/57)) ([06a54d8](https://github.com/Nikcio-labs/sandy/commit/06a54d869eb20e05ff0685b2b38cd6c2dbe61cea))

## [0.3.2](https://github.com/Nikcio-labs/sandy/compare/v0.3.1...v0.3.2) (2026-10-25)


### Bug Fixes

* **ci:** preserve msi/nsis layout when stashing Windows installers ([#55](https://github.com/Nikcio-labs/sandy/issues/55)) ([2e85f10](https://github.com/Nikcio-labs/sandy/commit/2e85f10b4677ed8e5a6bcf46da4b4603cc42a2e1))

## [0.3.1](https://github.com/Nikcio-labs/sandy/compare/v0.3.0...v0.3.1) (2026-10-25)


### Bug Fixes

* sign Microsoft Store bundle build ([#52](https://github.com/Nikcio-labs/sandy/issues/52)) ([677f75f](https://github.com/Nikcio-labs/sandy/commit/677f75f7df5c9575859201609449a6cc1e63ca8c))

## [0.3.0](https://github.com/Nikcio-labs/sandy/compare/v0.2.2...v0.3.0) (2026-10-25)


### Features

* add Microsoft Store distribution setup ([#8](https://github.com/Nikcio-labs/sandy/issues/8)) ([91b297d](https://github.com/Nikcio-labs/sandy/commit/91b297da818a1ff2c7590057b7cbd73e93fbcafa))

## [0.2.2](https://github.com/Nikcio-labs/sandy/compare/v0.2.1...v0.2.2) (2026-10-25)


### Bug Fixes

* **ci:** Fix release ([#46](https://github.com/Nikcio-labs/sandy/issues/46)) ([69b6d54](https://github.com/Nikcio-labs/sandy/commit/69b6d54cea31dd85a12630422490432c524e3441))

## [0.2.1](https://github.com/Nikcio-labs/sandy/compare/v0.2.0...v0.2.1) (2026-10-24)


### Bug Fixes

* **release:** Fix pub key ([#43](https://github.com/Nikcio-labs/sandy/issues/43)) ([98ec6b3](https://github.com/Nikcio-labs/sandy/commit/98ec6b326ba479a05c18222801dbcf74b001103f))

## [0.2.0](https://github.com/Nikcio-labs/sandy/compare/v0.1.0...v0.2.0) (2026-10-24)


### Features

* add copy log folder button to the debug log viewer ([#14](https://github.com/Nikcio-labs/sandy/issues/14)) ([7271cdd](https://github.com/Nikcio-labs/sandy/commit/7271cdd5c53ffd51618ed834c50603e48ed0ec29))
* add in-app updating ([#15](https://github.com/Nikcio-labs/sandy/issues/15)) ([ad68df0](https://github.com/Nikcio-labs/sandy/commit/ad68df02d1051cb72f2f1883615714131008d9a1))
* add tauri-plugin-log for app-level logging ([#21](https://github.com/Nikcio-labs/sandy/issues/21)) ([32c49e3](https://github.com/Nikcio-labs/sandy/commit/32c49e35fd567a9b31d68855277e6853a9b5d398))
* add template editing ([#35](https://github.com/Nikcio-labs/sandy/issues/35)) ([ff0cfbd](https://github.com/Nikcio-labs/sandy/commit/ff0cfbd9cfeaa76eb28db2d710f59e0715bd3bb5))
* allow templates without a workspace (mountless sandboxes) ([#2](https://github.com/Nikcio-labs/sandy/issues/2)) ([929693e](https://github.com/Nikcio-labs/sandy/commit/929693ea86887c67aaa7868b8367297cd1bd12d0))
* cache discovery results and serve kit data without network calls ([#36](https://github.com/Nikcio-labs/sandy/issues/36)) ([b64598d](https://github.com/Nikcio-labs/sandy/commit/b64598def19d12d95afab29b4f86a929d21edfdd))
* configure asset protocol scope ([#18](https://github.com/Nikcio-labs/sandy/issues/18)) ([82f4289](https://github.com/Nikcio-labs/sandy/commit/82f42895e768426aa67b1d05f6bcebc9bb839702))
* init ([bdd05b1](https://github.com/Nikcio-labs/sandy/commit/bdd05b1d5e5e8646f2123e465b68ba01a404c7df))
* remember window size and position across launches ([#16](https://github.com/Nikcio-labs/sandy/issues/16)) ([a481e12](https://github.com/Nikcio-labs/sandy/commit/a481e121e3cd7a8a9cbe2746bd6947c239f25a6c))
* use a custom titlebar with integrated window controls ([#17](https://github.com/Nikcio-labs/sandy/issues/17)) ([aa766d4](https://github.com/Nikcio-labs/sandy/commit/aa766d4ebd7638df45b1b3a6caa5203958dfdef5))
* use dialog and opener plugins for native file interactions ([#23](https://github.com/Nikcio-labs/sandy/issues/23)) ([e094609](https://github.com/Nikcio-labs/sandy/commit/e09460963e8aacdc32bf9f155ce46035682bbba2))


### Bug Fixes

* close launch dialog on success and show creation progress ([#12](https://github.com/Nikcio-labs/sandy/issues/12)) ([5be2d5c](https://github.com/Nikcio-labs/sandy/commit/5be2d5cd9fce9e8b013e0fb020febb48672526b6))
* download the docker install script to a private temp file ([#33](https://github.com/Nikcio-labs/sandy/issues/33)) ([15e14da](https://github.com/Nikcio-labs/sandy/commit/15e14da1260eb23c80f1824f33c6bed0a2cd45cb))
* remove the extra window scrollbar on Settings ([#37](https://github.com/Nikcio-labs/sandy/issues/37)) ([68ed077](https://github.com/Nikcio-labs/sandy/commit/68ed0774c1721a8f7f45d4ad5ea987cd13860707))
* show newest diagnostic log entries first ([#11](https://github.com/Nikcio-labs/sandy/issues/11)) ([d79f2f2](https://github.com/Nikcio-labs/sandy/commit/d79f2f2a198fec1f02e67cc9d9ef796a0f850b48))
* tighten the content security policy ([#20](https://github.com/Nikcio-labs/sandy/issues/20)) ([7a879c0](https://github.com/Nikcio-labs/sandy/commit/7a879c0db9de6f2dd0d66d52956c6eccbd56ff76))
