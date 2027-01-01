# Changelog

## [0.11.0](https://github.com/Nikcio-labs/sandy/compare/v0.10.0...v0.11.0) (2027-01-01)


### Features

* **connect:** add dashboard open menu and direct VS Code launch ([#296](https://github.com/Nikcio-labs/sandy/issues/296)) ([af49ed6](https://github.com/Nikcio-labs/sandy/commit/af49ed6a4c0c33e8297860b084315923d5824d0e))


### Bug Fixes

* **create:** keep failed launch console above action bar ([#249](https://github.com/Nikcio-labs/sandy/issues/249)) ([3979e2c](https://github.com/Nikcio-labs/sandy/commit/3979e2c82534969d77e3801773ed6b4b3fe63798))
* **create:** surface errors inside the Advanced drawer ([#251](https://github.com/Nikcio-labs/sandy/issues/251)) ([2188ebb](https://github.com/Nikcio-labs/sandy/commit/2188ebbd18d367f2b588db24615157d1b5bd373b))
* **storybook:** render markdown tables in the introduction ([#298](https://github.com/Nikcio-labs/sandy/issues/298)) ([937070d](https://github.com/Nikcio-labs/sandy/commit/937070df7f6a2595d45902f7aecdd0596b5bf407))

## [0.10.0](https://github.com/Nikcio-labs/sandy/compare/v0.9.0...v0.10.0) (2026-12-25)


### Features

* **create:** move template MCP selection to its own step ([#229](https://github.com/Nikcio-labs/sandy/issues/229)) ([53f86b4](https://github.com/Nikcio-labs/sandy/commit/53f86b42fe7fef0fcc9515669f24d1e407ba1d8e))
* **templates:** add secrets step when launching a template ([#233](https://github.com/Nikcio-labs/sandy/issues/233)) ([74d8ecd](https://github.com/Nikcio-labs/sandy/commit/74d8ecd51f4781ee3c8c21c5fc606711fb66727c))
* **templates:** redesign template inspector with specialized sbxenv.yaml editor ([#206](https://github.com/Nikcio-labs/sandy/issues/206)) ([73602ee](https://github.com/Nikcio-labs/sandy/commit/73602eed8dccc4c3f15f38f66bef8c6dc120ec69))
* **ui:** share input fields with live validation ([#204](https://github.com/Nikcio-labs/sandy/issues/204)) ([57f9e2f](https://github.com/Nikcio-labs/sandy/commit/57f9e2fe2ef53709f303b49babf968cec5fee837))
* **website:** build Sandy's Astro landing page and deploy with GitHub Pages ([#232](https://github.com/Nikcio-labs/sandy/issues/232)) ([ac01893](https://github.com/Nikcio-labs/sandy/commit/ac01893d967d49f02ff4cd2e0be2a13a0c4e0398))


### Bug Fixes

* **catalog:** cap descriptor expansion and retained discovery metadata ([#216](https://github.com/Nikcio-labs/sandy/issues/216)) ([9c97e59](https://github.com/Nikcio-labs/sandy/commit/9c97e592c52628ca17b54f24a840ceb72049887b))
* **create:** block saving with a relative template save path ([#243](https://github.com/Nikcio-labs/sandy/issues/243)) ([4ddddee](https://github.com/Nikcio-labs/sandy/commit/4ddddee587a643b0f965ba868ee14d3228af13fd))
* **create:** keep provider labels readable in compact rows ([#242](https://github.com/Nikcio-labs/sandy/issues/242)) ([725123e](https://github.com/Nikcio-labs/sandy/commit/725123ef4775c3e3ffbe1adacbe7f48504b35a34))
* **create:** read kit answers from own properties ([#169](https://github.com/Nikcio-labs/sandy/issues/169)) ([a7a71c0](https://github.com/Nikcio-labs/sandy/commit/a7a71c0a91f53eef38c18e7acba2baf88d90e4c7))
* **create:** report an unreadable trusted-provider list ([#171](https://github.com/Nikcio-labs/sandy/issues/171)) ([d24cd84](https://github.com/Nikcio-labs/sandy/commit/d24cd848cd23586e6564be181619c0a0a22ef7e4))
* **dashboard:** keep first paint and refresh notices stable ([#226](https://github.com/Nikcio-labs/sandy/issues/226)) ([7dafff7](https://github.com/Nikcio-labs/sandy/commit/7dafff7fc71f7d9ffa1f95b3c40542a9f6c47f94))
* **dashboard:** keep keyboard focus through actions ([#261](https://github.com/Nikcio-labs/sandy/issues/261)) ([f90512c](https://github.com/Nikcio-labs/sandy/commit/f90512cfb61e0d798c8e4784c435255d7cfa8e91))
* **dashboard:** release actions before the follow-up read ([#222](https://github.com/Nikcio-labs/sandy/issues/222)) ([7e32491](https://github.com/Nikcio-labs/sandy/commit/7e32491faba7ece36e8931cb8066e0e05a881a9e))
* **dashboard:** remove deleted sandbox row immediately and restore focus ([#256](https://github.com/Nikcio-labs/sandy/issues/256)) ([e470233](https://github.com/Nikcio-labs/sandy/commit/e470233e6f4366cd5856fe7036e97a89ce9d24a1))
* **ipc:** enforce coherent read and composite deadlines across sbx reads ([#223](https://github.com/Nikcio-labs/sandy/issues/223)) ([6ec35e5](https://github.com/Nikcio-labs/sandy/commit/6ec35e5d16a9dfbcee1999643e7a29168e91874f))
* **mcp:** block invalid local folder and environment values ([#252](https://github.com/Nikcio-labs/sandy/issues/252)) ([94aba6f](https://github.com/Nikcio-labs/sandy/commit/94aba6fd47a63df42c21467ff77ebd6330265394))
* **mcp:** focus Name when the add server dialog opens ([#238](https://github.com/Nikcio-labs/sandy/issues/238)) ([64c0ca2](https://github.com/Nikcio-labs/sandy/commit/64c0ca25f85d6c6a05462ce6108400cb933a7d5e))
* **mcp:** keep long attached sandbox names inside the pane ([#237](https://github.com/Nikcio-labs/sandy/issues/237)) ([a49fbe4](https://github.com/Nikcio-labs/sandy/commit/a49fbe46b74b2d2b67f54703b1b1b96a501fedf5))
* **mcp:** withhold add to sandbox when usage check is unavailable ([#235](https://github.com/Nikcio-labs/sandy/issues/235)) ([09bea76](https://github.com/Nikcio-labs/sandy/commit/09bea76000d518bce61b466869814c2beab95dba))
* **release:** isolate build artifacts per target before signing ([#172](https://github.com/Nikcio-labs/sandy/issues/172)) ([a5c61ab](https://github.com/Nikcio-labs/sandy/commit/a5c61ab617c5b9a1b96b50372b01b54b480305e6))
* **secrets:** keep registry credentials out of service secret actions ([#161](https://github.com/Nikcio-labs/sandy/issues/161)) ([71e22d2](https://github.com/Nikcio-labs/sandy/commit/71e22d279159922788ab545f9b0eff76d13d832f))
* **settings:** allow MCP secret names with colons ([#219](https://github.com/Nikcio-labs/sandy/issues/219)) ([56c5362](https://github.com/Nikcio-labs/sandy/commit/56c536245bec9ebea5529a74854d26ea78a95740))
* **settings:** read the list again after a write ([#217](https://github.com/Nikcio-labs/sandy/issues/217)) ([0ef69ad](https://github.com/Nikcio-labs/sandy/commit/0ef69adb0a2ab5d4b0bd65405ff4a4fafd136860))
* **settings:** show action errors and provider validation inline ([#239](https://github.com/Nikcio-labs/sandy/issues/239)) ([f6d0908](https://github.com/Nikcio-labs/sandy/commit/f6d0908628f0b7445a05dc832c2082e684efdaf1))
* **settings:** synchronize diagnostic log file across writes and clearing ([#210](https://github.com/Nikcio-labs/sandy/issues/210)) ([238def3](https://github.com/Nikcio-labs/sandy/commit/238def34e5fa80540a5bdcf24ec6879a388907ff))
* **settings:** unlock secrets dialogs when post-write re-read hangs ([#244](https://github.com/Nikcio-labs/sandy/issues/244)) ([4639b51](https://github.com/Nikcio-labs/sandy/commit/4639b517115179a80536b683728797d518e0c45f))
* **setup:** keep the splash window transparent from first paint ([#255](https://github.com/Nikcio-labs/sandy/issues/255)) ([bb73fde](https://github.com/Nikcio-labs/sandy/commit/bb73fde52da614265208a62ea69bb8f5f8b413e3))
* **templates:** accept a UTF-8 BOM in environment files ([#212](https://github.com/Nikcio-labs/sandy/issues/212)) ([10fd9e7](https://github.com/Nikcio-labs/sandy/commit/10fd9e7f40627c3e986f39530a3c46a3e727f201))
* **templates:** bound launch console output without dropping the live tail ([#225](https://github.com/Nikcio-labs/sandy/issues/225)) ([5ee1fd1](https://github.com/Nikcio-labs/sandy/commit/5ee1fd19aa4dee33e9d32f95b9f8ba404c1a0338))
* **templates:** bound stuck yaml saves with the action timeout ([#241](https://github.com/Nikcio-labs/sandy/issues/241)) ([ad92b38](https://github.com/Nikcio-labs/sandy/commit/ad92b38d51f60c259f97561f3a32d5f9c7306a43))
* **templates:** bound YAML analysis depth ([#215](https://github.com/Nikcio-labs/sandy/issues/215)) ([26ea9b5](https://github.com/Nikcio-labs/sandy/commit/26ea9b563e3eae79842ed59aae809817f4f7c1eb))
* **templates:** edit CRLF environment files without corrupting offsets ([#214](https://github.com/Nikcio-labs/sandy/issues/214)) ([2a09c5c](https://github.com/Nikcio-labs/sandy/commit/2a09c5ca88f0d964ceb4a34970793fcca8e96ece))
* **templates:** enforce shared YAML size and nesting bounds at the Environment boundary ([#213](https://github.com/Nikcio-labs/sandy/issues/213)) ([cc1dafd](https://github.com/Nikcio-labs/sandy/commit/cc1dafd39ebc6abbb3f8fca4f2aef80d27fd0019))
* **templates:** focus secret editor without relying on animation frames ([#265](https://github.com/Nikcio-labs/sandy/issues/265)) ([8bc39c8](https://github.com/Nikcio-labs/sandy/commit/8bc39c8be20e46e70eed47150d6d0cd74af0cf01))
* **templates:** gate launch on sandbox check and return structured launch outcome ([#228](https://github.com/Nikcio-labs/sandy/issues/228)) ([fbdd4bd](https://github.com/Nikcio-labs/sandy/commit/fbdd4bd4942bc90f5b63315144423925c49da999))
* **templates:** keep template file and library index consistent on update failure ([#211](https://github.com/Nikcio-labs/sandy/issues/211)) ([fe72aa8](https://github.com/Nikcio-labs/sandy/commit/fe72aa88353b2941a16e0e2187dfac9a54f491fb))
* **templates:** refuse a workspace override for a mountless template ([#159](https://github.com/Nikcio-labs/sandy/issues/159)) ([5810236](https://github.com/Nikcio-labs/sandy/commit/5810236682d7e7af7f4ad3f118b2c3c0e3902083))
* **templates:** replace the whole token when accepting a completion ([#227](https://github.com/Nikcio-labs/sandy/issues/227)) ([4308fbf](https://github.com/Nikcio-labs/sandy/commit/4308fbf06dd839afe9ea3cb5f2967f0e38123898))
* **templates:** require a main workspace for additional workspaces ([#221](https://github.com/Nikcio-labs/sandy/issues/221)) ([ed495ab](https://github.com/Nikcio-labs/sandy/commit/ed495abdf002bcdb5cec82b04b378df402857e16))
* **templates:** wrap long sandbox names in launch secrets and header ([#240](https://github.com/Nikcio-labs/sandy/issues/240)) ([0512385](https://github.com/Nikcio-labs/sandy/commit/05123855e4850d92a52d7c6a20ba4c26335f31b1))
* **toast:** wrap long unbroken content inside the toast region ([#250](https://github.com/Nikcio-labs/sandy/issues/250)) ([27b6122](https://github.com/Nikcio-labs/sandy/commit/27b6122a24f873448c2d245fe6eb4365caae62f4))
* **ui:** keep combobox menus inside the window ([#220](https://github.com/Nikcio-labs/sandy/issues/220)) ([e266b00](https://github.com/Nikcio-labs/sandy/commit/e266b00323e643ce77362893be7a262a599cd184))
* **ui:** reserve the rail footer height ([#218](https://github.com/Nikcio-labs/sandy/issues/218)) ([fc23bf5](https://github.com/Nikcio-labs/sandy/commit/fc23bf5dd6b6387bee39ebfea6581ffc7317ff63))
* **ui:** truncate long names in headers ([#224](https://github.com/Nikcio-labs/sandy/issues/224)) ([30bdafe](https://github.com/Nikcio-labs/sandy/commit/30bdafe8c52295cc091c52470987e080ebecbd9a))
* **updates:** bound block and inline markdown recursion in release notes ([#209](https://github.com/Nikcio-labs/sandy/issues/209)) ([01cc37a](https://github.com/Nikcio-labs/sandy/commit/01cc37a0769963639848c2f4169db89ae1dbdb60))
* **updates:** keep changelog close button visible while scrolling ([#236](https://github.com/Nikcio-labs/sandy/issues/236)) ([74e5969](https://github.com/Nikcio-labs/sandy/commit/74e5969c5f8959722233abafa6a4674ae7a7bf4a))

## [0.9.0](https://github.com/Nikcio-labs/sandy/compare/v0.8.0...v0.9.0) (2026-12-13)


### Features

* animate startup boot splash as a single seamless graphic ([#188](https://github.com/Nikcio-labs/sandy/issues/188)) ([62b159c](https://github.com/Nikcio-labs/sandy/commit/62b159cd3c2411f4852b765d0f9d6ee82b3dde96))
* **create:** label mixins with provider display names ([#190](https://github.com/Nikcio-labs/sandy/issues/190)) ([9c4a6a7](https://github.com/Nikcio-labs/sandy/commit/9c4a6a7ff0e8fe7ff361fd4781a97bb3ac920da6))
* **create:** move wizard step progression into app rail on wide viewports ([#186](https://github.com/Nikcio-labs/sandy/issues/186)) ([169d03a](https://github.com/Nikcio-labs/sandy/commit/169d03a05548f3db683c9fec2e09df09daa8c9d2))
* **create:** redesign template management wizard, panes, and launch screen ([#185](https://github.com/Nikcio-labs/sandy/issues/185)) ([2f67ce3](https://github.com/Nikcio-labs/sandy/commit/2f67ce3e08daa94eb9b2afe98dc11aadf130681e))
* **dashboard:** expand sandbox avatar glyphs and tints ([#198](https://github.com/Nikcio-labs/sandy/issues/198)) ([6c68128](https://github.com/Nikcio-labs/sandy/commit/6c6812811747b6f343d838ae5ac8e1a295be3551))
* **mcp:** add a server catalog and connect sandbox templates ([#199](https://github.com/Nikcio-labs/sandy/issues/199)) ([26fc886](https://github.com/Nikcio-labs/sandy/commit/26fc88685a939c0a557b8026c823a5e98a8de3a2))
* **rail:** make the whole update footer clickable ([#194](https://github.com/Nikcio-labs/sandy/issues/194)) ([7f6c455](https://github.com/Nikcio-labs/sandy/commit/7f6c455ac92f7ad60c9821f8cf8ca1bb1a82dd63))
* redesign Sandy for focused workflows and smaller windows ([#182](https://github.com/Nikcio-labs/sandy/issues/182)) ([0724de0](https://github.com/Nikcio-labs/sandy/commit/0724de0c2955f9e2d1e97e983c39ca1418458126))
* support local template files and local kit folder providers ([#202](https://github.com/Nikcio-labs/sandy/issues/202)) ([2e62b09](https://github.com/Nikcio-labs/sandy/commit/2e62b09aaf6416536779460b9fa76ff1d5aebe6d))
* **templates:** launch saved templates in the create-style pane ([#201](https://github.com/Nikcio-labs/sandy/issues/201)) ([4463366](https://github.com/Nikcio-labs/sandy/commit/4463366447b7045c6ae7d52aaeb68d37f145902d))
* **ui:** align pane headers with page headers ([#200](https://github.com/Nikcio-labs/sandy/issues/200)) ([75d24ec](https://github.com/Nikcio-labs/sandy/commit/75d24ec2a0795af5a9c5bb1f6e4ec8d28a70309b))


### Bug Fixes

* **acl:** scope window capabilities to the commands each window invokes ([#164](https://github.com/Nikcio-labs/sandy/issues/164)) ([5f90cec](https://github.com/Nikcio-labs/sandy/commit/5f90cec7ec532a09b7aae21ebb10ed17179c068b))
* **catalog:** bound flow-collection openers in kit descriptors ([#158](https://github.com/Nikcio-labs/sandy/issues/158)) ([d3d69da](https://github.com/Nikcio-labs/sandy/commit/d3d69da422df06187eddd651a31a32d529aac801))
* **dashboard:** give the inspector state pill room below the banner ([#191](https://github.com/Nikcio-labs/sandy/issues/191)) ([babd666](https://github.com/Nikcio-labs/sandy/commit/babd6666c9f93dee6334f08945d40cdaf7d701d2))
* **dashboard:** list inspector workspaces on separate lines ([#205](https://github.com/Nikcio-labs/sandy/issues/205)) ([be86003](https://github.com/Nikcio-labs/sandy/commit/be86003560e0e4e445565a0618f1fdeaa1577213))
* **dashboard:** report a stale sbx daemon as an app error ([#152](https://github.com/Nikcio-labs/sandy/issues/152)) ([ca0512c](https://github.com/Nikcio-labs/sandy/commit/ca0512c258fbffa3cfa383a7c622de3fca6817f6))
* **settings:** align the settings page with the shared page layout ([#203](https://github.com/Nikcio-labs/sandy/issues/203)) ([10ffc85](https://github.com/Nikcio-labs/sandy/commit/10ffc85469e8b00e8fe6d838220e245807265f97))
* **settings:** correct the secrets key icon ([#195](https://github.com/Nikcio-labs/sandy/issues/195)) ([8d07752](https://github.com/Nikcio-labs/sandy/commit/8d077529906d082e67c52095b991ce5a1c9648a5))
* **settings:** withhold protected CLI stdout on failure ([#160](https://github.com/Nikcio-labs/sandy/issues/160)) ([785410f](https://github.com/Nikcio-labs/sandy/commit/785410f277604a7616595f599be225cee4deb2b5))
* **ui:** align the focus ring with control borders ([#189](https://github.com/Nikcio-labs/sandy/issues/189)) ([f1c5597](https://github.com/Nikcio-labs/sandy/commit/f1c5597ac52f3938a4637751c8475f2e2db02a3f))
* **ui:** keep info tips above surrounding content ([#192](https://github.com/Nikcio-labs/sandy/issues/192)) ([592626b](https://github.com/Nikcio-labs/sandy/commit/592626b7fd77012a64f43ff4f5092bce3af7d491))
* **ui:** keep the info and help icons in the line style at small sizes ([#196](https://github.com/Nikcio-labs/sandy/issues/196)) ([b893211](https://github.com/Nikcio-labs/sandy/commit/b893211a5ec555a119a4ace8cadf4fcaf42f18ef))
* **updates:** drop data and aria attributes from release notes ([#155](https://github.com/Nikcio-labs/sandy/issues/155)) ([ea0eac9](https://github.com/Nikcio-labs/sandy/commit/ea0eac9fccffb6e3d0be1fde0e86e6282d1f7aad))
* **updates:** keep the changelog close button in the top-right corner ([#197](https://github.com/Nikcio-labs/sandy/issues/197)) ([498e184](https://github.com/Nikcio-labs/sandy/commit/498e18469700cd6ef44be375daf3dbaeb39f63e6))
* **updates:** show the installed version as plain text ([#193](https://github.com/Nikcio-labs/sandy/issues/193)) ([e7745a1](https://github.com/Nikcio-labs/sandy/commit/e7745a13415e0b3ece39d853184425d427c955f4))

## [0.8.0](https://github.com/Nikcio-labs/sandy/compare/v0.7.2...v0.8.0) (2026-12-12)


### Features

* **create:** recommend the shell workload ([#150](https://github.com/Nikcio-labs/sandy/issues/150)) ([885137e](https://github.com/Nikcio-labs/sandy/commit/885137e9c5da4b867051f9a945386c8ada2f736d))
* open updates from the rail version label ([#129](https://github.com/Nikcio-labs/sandy/issues/129)) ([d18832e](https://github.com/Nikcio-labs/sandy/commit/d18832ea44019700de1cb0d27850572484a89512))
* **setup:** replace clipboard step with a one-time tip ([#130](https://github.com/Nikcio-labs/sandy/issues/130)) ([f66c271](https://github.com/Nikcio-labs/sandy/commit/f66c271288e73df98b8b2fd0cc4da045414d6870))
* **templates:** simplify setup, version mixins independently and show launch output ([#147](https://github.com/Nikcio-labs/sandy/issues/147)) ([c594740](https://github.com/Nikcio-labs/sandy/commit/c594740d2234b9e6c70e6d4cd1eb0fb4f71ffb2d))


### Bug Fixes

* **catalog:** reject oversized and alias-heavy kit descriptors ([#146](https://github.com/Nikcio-labs/sandy/issues/146)) ([66da4ca](https://github.com/Nikcio-labs/sandy/commit/66da4cae952996a3383e47b6fe05a475518ffefc))
* **create:** label legacy template tools with discovered release ([#151](https://github.com/Nikcio-labs/sandy/issues/151)) ([907e770](https://github.com/Nikcio-labs/sandy/commit/907e770d6642aaed263bc8c7e15938df095d6abc))
* **dashboard:** keep kit volumes out of the removal promise ([#153](https://github.com/Nikcio-labs/sandy/issues/153)) ([ebba04d](https://github.com/Nikcio-labs/sandy/commit/ebba04dd892d5a4f4b06306d274eea88606e204d))
* **dialogs:** unlock dialogs when a CLI call never settles ([#135](https://github.com/Nikcio-labs/sandy/issues/135)) ([69a524a](https://github.com/Nikcio-labs/sandy/commit/69a524a4e34fba146bab296f7053fe7001fc08d6))
* **environments:** refuse symlinked template files on update ([#136](https://github.com/Nikcio-labs/sandy/issues/136)) ([fab5626](https://github.com/Nikcio-labs/sandy/commit/fab5626a9dc946cdb706bb60122786b7b05c84e5))
* gate app commands behind the acl manifest ([#142](https://github.com/Nikcio-labs/sandy/issues/142)) ([8cfabdf](https://github.com/Nikcio-labs/sandy/commit/8cfabdfd73986339dd7ad8a9cd75a5cbca16a82a))
* **github:** bound the response cache by bytes ([#131](https://github.com/Nikcio-labs/sandy/issues/131)) ([c671c7b](https://github.com/Nikcio-labs/sandy/commit/c671c7bbf34c90f67231facf10e95a0f7130f78e))
* **release:** keep the updater key out of release build environments ([#144](https://github.com/Nikcio-labs/sandy/issues/144)) ([ff95690](https://github.com/Nikcio-labs/sandy/commit/ff9569028c53cb5ff069da0f3da8c041b6d478cc))
* **secrets:** reject non-object secret list reports ([#132](https://github.com/Nikcio-labs/sandy/issues/132)) ([b63c029](https://github.com/Nikcio-labs/sandy/commit/b63c029c412ba69b840c846255cff9784bff33bf))
* **settings:** skip key-less records instead of failing the list ([#138](https://github.com/Nikcio-labs/sandy/issues/138)) ([85fea32](https://github.com/Nikcio-labs/sandy/commit/85fea320fc43a35db18a7af3362de338bb3833d6))
* **updates:** allow opening release-note links ([#141](https://github.com/Nikcio-labs/sandy/issues/141)) ([8062b42](https://github.com/Nikcio-labs/sandy/commit/8062b42f49463cc8690ab85d13df9c2645ae3b6a))
* **updates:** bind the manifest version to the signed release ([#137](https://github.com/Nikcio-labs/sandy/issues/137)) ([9607bbf](https://github.com/Nikcio-labs/sandy/commit/9607bbfa96204109faf8a1d9b5583ea68fd6c268))
* **updates:** keep changelog links from navigating the webview ([#139](https://github.com/Nikcio-labs/sandy/issues/139)) ([3803a49](https://github.com/Nikcio-labs/sandy/commit/3803a49df71eadf7b51b33b4cf88b6a4258562ad))
* **updates:** paint download progress without an inline style ([#133](https://github.com/Nikcio-labs/sandy/issues/133)) ([98f3d47](https://github.com/Nikcio-labs/sandy/commit/98f3d472452f1dacec24e78b8715bd5eddb757b1))
* **updates:** restrict release notes to markdown markup ([#134](https://github.com/Nikcio-labs/sandy/issues/134)) ([ead88f4](https://github.com/Nikcio-labs/sandy/commit/ead88f4b1f87bc5aa73eda6f0b700f3572bf2b97))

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
