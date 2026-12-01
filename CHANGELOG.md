# Changelog

## [1.5.0](https://github.com/funmusicplace/mirlo/compare/v1.4.0...v1.5.0) (2026-12-01)

<!-- summary -->

Main thing is 2 factor auth for admin, who can set pretty dangerous log in stuff. The next time you access the admin panel you'll be asked to set up a passkey or an authenticator app.

<!-- /summary -->


### Features

* **auth:** keep admins verified for 7 days instead of 12 hours ([2edd8d6](https://github.com/funmusicplace/mirlo/commit/2edd8d60a1b41b163ca5cddc58ebb8156284cc17))
* **auth:** require a second factor for admin powers, alert admins ([b9f0820](https://github.com/funmusicplace/mirlo/commit/b9f08203de6dc2555dc5cc644adcec69746d1c50))
* credit a release to several artists and mark track artists as main or featured ([bd5a6e1](https://github.com/funmusicplace/mirlo/commit/bd5a6e199d7e21386d25b5b1f3abfe8b7116cedc))
* **supporters:** manually add promo subscribers with an expiry date ([580b0fb](https://github.com/funmusicplace/mirlo/commit/580b0fb952715f20de19f500ebfcc4109d0ed2b2))


### Bug Fixes

* **admin:** register security keys separately from passkeys ([919a8b2](https://github.com/funmusicplace/mirlo/commit/919a8b2219c3d585175b66c8984fb4f6bd59b0ad))
* **admin:** set a WebAuthn display name so LastPass hands off keys ([99861c2](https://github.com/funmusicplace/mirlo/commit/99861c26afb051d84af2df3d6c1164ce4013a6cc))
* **artist:** don't crash when support is the home page's default section ([56e0557](https://github.com/funmusicplace/mirlo/commit/56e0557bf168d5336be965d20ff7fbddee26b06e))
* **auth:** widen webauthn userID to the Uint8Array type the lib expects ([191a631](https://github.com/funmusicplace/mirlo/commit/191a631fe478183b664e4f3c6f2d81f508e65327))
* **checkout:** don't gate the pay button on Stripe's complete flag ([f3d9276](https://github.com/funmusicplace/mirlo/commit/f3d92763aebd4570a4658535f7a812245430e2a8))
* **checkout:** don't offer a download link after a subscription ([756c3f0](https://github.com/funmusicplace/mirlo/commit/756c3f099d2194bc8bc828d62fae047887eaf5f6))
* **config:** drop the last CLIENT_DOMAIN reads after domain consolidation ([284854c](https://github.com/funmusicplace/mirlo/commit/284854cc773db2583e30934c3a56053558b2a487))
* find releases and tracks even for the new credited artist names ([ddaba29](https://github.com/funmusicplace/mirlo/commit/ddaba294a08e2321fed8b5faf5291a622fa40fca))
* find releases and tracks even for the new credited artist names ([5839148](https://github.com/funmusicplace/mirlo/commit/583914855f5069a0bcf293db253fe1efdc566c2b))
* **render:** restrict db/redis to internal, give umami its own role ([4279ff2](https://github.com/funmusicplace/mirlo/commit/4279ff23489a83c6a2b701182b1691a2ba814362))
* show legacy co-authors as main track artists again ([84a54dc](https://github.com/funmusicplace/mirlo/commit/84a54dc24bc003d8c556ca3ea9946a97ee7e7c24))
* show legacy co-authors as main track artists again ([fe32cb5](https://github.com/funmusicplace/mirlo/commit/fe32cb5d42f8240e7cc0922e26a017d15fcb8950))
* stop listing deleted merch on release pages ([b28d0f9](https://github.com/funmusicplace/mirlo/commit/b28d0f9d93a924f11fd7548f8104186f7e16bd55))
* stop listing deleted merch on release pages ([c10d9f5](https://github.com/funmusicplace/mirlo/commit/c10d9f5d0a16ab8eb9d134ef642fc23625dba686))
* **trackGroups:** email purchase link only to the signed-in user ([7d595f8](https://github.com/funmusicplace/mirlo/commit/7d595f89f66118663d958cff5d91885034dbb2d8))

## [1.4.0](https://github.com/funmusicplace/mirlo/compare/v1.3.0...v1.4.0) (2026-11-23)


### Features

* add UPC to releases and ISWC to tracks ([7213cfe](https://github.com/funmusicplace/mirlo/commit/7213cfea4437ba978fe0ceaee452bfba50516f3a))
* **admin:** report dashboard figures in the instance default currency ([8eef4be](https://github.com/funmusicplace/mirlo/commit/8eef4be0b072b2a57eeeb93664ed090047e60a1f))
* **admin:** show users' last seen timestamp ([2faf173](https://github.com/funmusicplace/mirlo/commit/2faf173a457c35b10b5c60b19894665f3c3dbb8b))
* **admin:** split top-X stats into per-table endpoints with CSV export ([0ec42a7](https://github.com/funmusicplace/mirlo/commit/0ec42a7c323b90bff99246b9f4130c390658baaf))
* let admins upload custom fonts and choose the title and text fonts ([79c9188](https://github.com/funmusicplace/mirlo/commit/79c9188b7c6940c35c13d8de8b28d0e60654f2a3))
* **oauth:** add pos scope for card reader sales ([d728f3b](https://github.com/funmusicplace/mirlo/commit/d728f3b0042854b6e49c4d99cded5b05f93f037e))
* **tiers:** let artists hide subscription tiers from their profile ([6165e49](https://github.com/funmusicplace/mirlo/commit/6165e4905bd7211bdf97d35813774b80ba738f4a))
* **tiers:** return subscriber count on manage tier endpoints ([53d2a98](https://github.com/funmusicplace/mirlo/commit/53d2a9856d704dd4cd5b6ec31e9d8ae84344ab88))


### Bug Fixes

* **admin:** address review of top-X stats and pos scope ([#2623](https://github.com/funmusicplace/mirlo/issues/2623)) ([91ce97d](https://github.com/funmusicplace/mirlo/commit/91ce97d0e294a11d23f7703e06eadda07d6c0bd7))
* **admin:** use the Turnstile secret saved in settings ([e4964c6](https://github.com/funmusicplace/mirlo/commit/e4964c6f7dc5aa4d33d2df73beb6f21466281308))
* **api:** count logged-in listeners per account, show refused streams ([e42d7d7](https://github.com/funmusicplace/mirlo/commit/e42d7d7f47e52545f64710154ac5e0b0fc80b394))
* **api:** only stream to Mirlo and approved clients, rate-limited per IP ([3da1be5](https://github.com/funmusicplace/mirlo/commit/3da1be569ef9ad5e63cb35b20281aaaaef1bfdf9))
* **api:** only stream to Mirlo's own pages and approved clients ([90afb30](https://github.com/funmusicplace/mirlo/commit/90afb30c9f8f0b9e48cc90e994edf83f900bd013))
* **api:** refuse only cross-site playlist requests, before the DB lookup ([08dce66](https://github.com/funmusicplace/mirlo/commit/08dce662ef605184c155244960f5391adfd9dd45))
* **auth:** answer password resets the same for any email ([0c7258f](https://github.com/funmusicplace/mirlo/commit/0c7258f7eef75920bb941bffd88a69f2857c056f))
* **auth:** trim the signup response ([fc7af6e](https://github.com/funmusicplace/mirlo/commit/fc7af6e68f383356fd52f6042da4857b4b8dacf6))
* **checkout:** keep unpaid intents' carts past the 60-day cleanup ([3cbe073](https://github.com/funmusicplace/mirlo/commit/3cbe073bfcda0651556fa7a3463f9c4506db374d))
* **chore:** update express-rate-limit to rate limit by ip ([4423f39](https://github.com/funmusicplace/mirlo/commit/4423f398fec744034a793cf6efb673be4e0e286f))
* **client:** open one purchase dialog from a buy link ([7ede413](https://github.com/funmusicplace/mirlo/commit/7ede4131a014eb4398249a9b47e25641cea203c5))
* **clients:** create the frontend client from API_DOMAIN ([eebfe2f](https://github.com/funmusicplace/mirlo/commit/eebfe2f55eb8ba77faea12bcd696b7cce094a90b)), closes [#2625](https://github.com/funmusicplace/mirlo/issues/2625)
* **client:** stop the page scrolling behind a dialog that opens on load ([da0b3df](https://github.com/funmusicplace/mirlo/commit/da0b3df518a26d19f6f43b92f687023e9179c889))
* **docker:** keep the host Prisma client out of images ([6eacbf9](https://github.com/funmusicplace/mirlo/commit/6eacbf93620b2089691d298feeebdf95a922b3e5))
* **email:** link the instance, not mirlo.space, in follow confirmation ([a4ea95c](https://github.com/funmusicplace/mirlo/commit/a4ea95c15e4814f39beaf26b0321f3ec9f8d7fb3))
* **emails:** open the purchase dialog from the album purchase email ([93026a6](https://github.com/funmusicplace/mirlo/commit/93026a696c8abc94ebdc5e15c88dfdd458d92cad))
* embed single releases with the track widget instead of an empty trackgroup widget ([c8f286e](https://github.com/funmusicplace/mirlo/commit/c8f286e9c537e12f3819b4fc0ff4ae31f03e5978))
* **fundraiser:** lock the fundraiser before cancelling pledges ([#2539](https://github.com/funmusicplace/mirlo/issues/2539)) ([45ce7f8](https://github.com/funmusicplace/mirlo/commit/45ce7f830e2834b0616586c605d78a966e1cea91))
* **fundraiser:** make fundraiser delete atomic ([#2539](https://github.com/funmusicplace/mirlo/issues/2539)) ([5cc81eb](https://github.com/funmusicplace/mirlo/commit/5cc81eb8e6def39c15f34ef6076fa493531d10e9))
* **fundraisers:** show a release's fundraiser once it's added ([#2629](https://github.com/funmusicplace/mirlo/issues/2629)) ([8147339](https://github.com/funmusicplace/mirlo/commit/8147339146ddee6570658544be750e25e6cfa14a))
* group the sale and Hype Circle settings of a track under Track settings ([9cedcc9](https://github.com/funmusicplace/mirlo/commit/9cedcc928ffb94b75bfb7d6b6e74aee18ec175b6))
* **images:** drop files of images deleted while processing ([968f538](https://github.com/funmusicplace/mirlo/commit/968f53896d329cce7d21497317f2e7fa634afe7f)), closes [#2596](https://github.com/funmusicplace/mirlo/issues/2596)
* **merch:** show merch without shipping destinations ([c89f24e](https://github.com/funmusicplace/mirlo/commit/c89f24ef30ecf68ad6b31a06f50c5498e633d462))
* **pos:** never credit point-of-sale sales to the seller ([59a1ca4](https://github.com/funmusicplace/mirlo/commit/59a1ca4aa7fba7f2cb504918879e3ba69710baca))
* **pos:** report declined reader payments in purchase status ([3749bfc](https://github.com/funmusicplace/mirlo/commit/3749bfc0cca9635b97b87a360c58a04c6b757cd7))
* **pos:** require email for subscriptions, skip email recovery ([ba53fa1](https://github.com/funmusicplace/mirlo/commit/ba53fa17edc475b0fda1d9eec0d7800fe76d8638))
* **pos:** skip shipping on merch sold in person ([8ff9e9e](https://github.com/funmusicplace/mirlo/commit/8ff9e9ec79ef6dcef1904ba34a4855eab7eacdfe))
* **pos:** stop crediting card reader sales to the operator ([6af40ba](https://github.com/funmusicplace/mirlo/commit/6af40ba57fb6b31f35980751c1a65064414d1d04))
* **profile:** turn catalogue purchase off for new artists ([e45df9c](https://github.com/funmusicplace/mirlo/commit/e45df9c4404a9acba10d4a3d5831aad3314b7c4c)), closes [#2621](https://github.com/funmusicplace/mirlo/issues/2621)
* **purchase:** keep cart items on the checkout, not in Stripe metadata ([15c8cec](https://github.com/funmusicplace/mirlo/commit/15c8cec15b6349af540f48a48c3db29268790a56))
* **purchase:** record intents on implicit checkouts, refuse empty carts ([2ba49b4](https://github.com/funmusicplace/mirlo/commit/2ba49b4307dab375f8ec6ea32a646ffb61642d52))
* put the payment receiver and download codes in the pricing section ([e0a5092](https://github.com/funmusicplace/mirlo/commit/e0a5092c5972b9d66c6d3df7b6d995e5f6cdb201))
* **releases:** block moving a release with open pledges ([2ff059b](https://github.com/funmusicplace/mirlo/commit/2ff059b453d6fe4c0abbd3a0ed4aca3420f6aa3f))
* **releases:** show why moving a release failed ([#2540](https://github.com/funmusicplace/mirlo/issues/2540)) ([0baa0ab](https://github.com/funmusicplace/mirlo/commit/0baa0ab28968ff5028b0dd365c661ce38990a468))
* reset the widget elapsed time when the Mirlo player moves to another track ([20c0572](https://github.com/funmusicplace/mirlo/commit/20c05728c439e07d212b568869fa6050345842db))
* restore two pre-order hints accidentally delete from the translation ([df6215c](https://github.com/funmusicplace/mirlo/commit/df6215c7689c676bedc5d8d870e59f94d3fec9dc))
* **sales:** keep payee ids out of fundraiser success email ([e8fe130](https://github.com/funmusicplace/mirlo/commit/e8fe1308ccc926374db3fddb45d98546e188e526))
* **sales:** leave failed charges out of sales ([bf7f31c](https://github.com/funmusicplace/mirlo/commit/bf7f31c68ae104cb258b27b7217ae3cd44731a3b))
* **sales:** number fundraiser pledge charges ([b69f8dd](https://github.com/funmusicplace/mirlo/commit/b69f8dd855f5e1d9a0d75acd87afc41becd70359))
* **sales:** number transaction IDs per seller ([d9ae30a](https://github.com/funmusicplace/mirlo/commit/d9ae30ab86b4dcbab1be9c897644ef7458ca7c16)), closes [#2594](https://github.com/funmusicplace/mirlo/issues/2594)
* **setup:** save default currency from the platform policy step ([fcc86e6](https://github.com/funmusicplace/mirlo/commit/fcc86e6deb1eae5e3213cb43fb24f886b29c2c6c))
* **spam:** require a Turnstile site key and reset after errors ([#2611](https://github.com/funmusicplace/mirlo/issues/2611)) ([a308ea0](https://github.com/funmusicplace/mirlo/commit/a308ea0c99608853c79e0d20245dd56ab05745e5))
* **storage:** set up a bucket once, not on every upload URL ([5410245](https://github.com/funmusicplace/mirlo/commit/54102456454d61500d6ca76aed8aac26d6686ea8))
* tidy some nitpicks in the edit release page layout ([61952b6](https://github.com/funmusicplace/mirlo/commit/61952b6d980518e6191e3408e8923b87d52a6500))
* **tiers:** keep hidden tiers' releases subscriber exclusive ([#2619](https://github.com/funmusicplace/mirlo/issues/2619)) ([5d59d18](https://github.com/funmusicplace/mirlo/commit/5d59d18996810db1510e265b654646ba2fe2553b))
* **upload:** decode UTF-8 text in WAV tags ([6ad92e6](https://github.com/funmusicplace/mirlo/commit/6ad92e66491938caea2c84a2979020c9da92f4f9)), closes [#2603](https://github.com/funmusicplace/mirlo/issues/2603)
* **users:** store emails lowercase to stop case-duplicate accounts ([a801c71](https://github.com/funmusicplace/mirlo/commit/a801c71d8681a898cca47b1f16bcee28da08c6d5))

## [1.3.0](https://github.com/funmusicplace/mirlo/compare/v1.2.0...v1.3.0) (2026-11-16)


### Features

* **artists:** opt-in email when a supporter's subscription ends ([120d935](https://github.com/funmusicplace/mirlo/commit/120d935b18522f487c4179853189b39e946a3b83))
* **fundraisers:** add a public fundraiser page ([0c880d5](https://github.com/funmusicplace/mirlo/commit/0c880d53d0f4356860ac9ea21488ce63548165b5))
* **fundraisers:** change or cancel a pledge from the fundraiser page ([3ed00d8](https://github.com/funmusicplace/mirlo/commit/3ed00d85a95e2cc22ae91e17be94996e27a11c38))
* **fundraisers:** describe fundraiser pages to search and link previews ([8dcf38d](https://github.com/funmusicplace/mirlo/commit/8dcf38d7d808d9e2ee6355c2afe32b4322089808))
* **fundraisers:** progress gauge and artist avatar on fundraiser page ([83ed4f5](https://github.com/funmusicplace/mirlo/commit/83ed4f563e4bd4e8e16d53f2e12964da12731733))
* **fundraisers:** rework the fundraiser page and edit page ([cbb42fc](https://github.com/funmusicplace/mirlo/commit/cbb42fc597a76c325c6937e68c33bde13c6fc5d2))
* **fundraisers:** show the fees under the goal ([3b1ed97](https://github.com/funmusicplace/mirlo/commit/3b1ed97fbf80b5d798a83a7811788eec14231cb4))
* **fundraisers:** two-column fundraiser page with recent pledge ([ccf9e7b](https://github.com/funmusicplace/mirlo/commit/ccf9e7b7e9bac72d72a57f7591568d3c08d255b5))
* **instance:** logo as favicon, instance artist links in footer ([#2525](https://github.com/funmusicplace/mirlo/issues/2525)) ([c638da0](https://github.com/funmusicplace/mirlo/commit/c638da0509ec21138493836d7d255480ca9c5e51))
* let users remove a fediverse mention from their notifications ([7110697](https://github.com/funmusicplace/mirlo/commit/711069779f138a5a64614e5988187042ee457e9d))
* notify artists when they are mentioned on the fediverse ([f0e56fa](https://github.com/funmusicplace/mirlo/commit/f0e56fa8256c49f8197c414e989e325093a7c5b1))
* show fediverse mentions in the notification feed ([fd4b234](https://github.com/funmusicplace/mirlo/commit/fd4b234bda17dcf4bc2111386cf144367d976f28))


### Bug Fixes

* **artist-form:** put unsubscribe toggle below thank-you messages ([69e060e](https://github.com/funmusicplace/mirlo/commit/69e060eaf490b3e2a994a82eb0d074c6d4c4345d))
* **auth:** address review (one row per app, disconnect drops every grant, prune token-less grants) ([c4e8e14](https://github.com/funmusicplace/mirlo/commit/c4e8e1499da7583d42ffdb0b214d17536a3dedbd))
* do not require build-time vars for api and client domain ([68256b7](https://github.com/funmusicplace/mirlo/commit/68256b750fd5ee2d373a55f92eb55004db920171))
* do not require build-time vars for api and client domain ([a4918e2](https://github.com/funmusicplace/mirlo/commit/a4918e2d88a0d20f782fae1e63a88b4f8fd00be9))
* **emails:** avoid nested t() in subscription-ended subject ([f3158ba](https://github.com/funmusicplace/mirlo/commit/f3158baa11c924707e483a66f3a5c48a07e50159))
* **footer:** remove discord from footer ([0d07cee](https://github.com/funmusicplace/mirlo/commit/0d07cee8fbdac6c3701047e9acb760861985ec05))
* **fundraiser:** responses to feedback ([96004db](https://github.com/funmusicplace/mirlo/commit/96004dbbba9dab1b90097c485e7422443722c6f9))
* **fundraisers:** block removal mid-charge; document the platform fee ([fce2601](https://github.com/funmusicplace/mirlo/commit/fce2601da96e4d63e8cfcd06f91db4d8e77a0c8b))
* **fundraisers:** guard pledge webhook and price; a11y, docs, styles ([92f121e](https://github.com/funmusicplace/mirlo/commit/92f121e7f35c398443e57d357cd33380e9e1a0e4))
* **fundraisers:** link pledge emails and returns to the fundraiser page ([1bf50cb](https://github.com/funmusicplace/mirlo/commit/1bf50cb2579f8737b7d55b98e510c0cd6147c73d))
* **fundraisers:** review fixes, confirmations and artist card ([0999cfd](https://github.com/funmusicplace/mirlo/commit/0999cfdf73244d37ac24b7e1132f41c93a95387d))
* **fundraisers:** show the same raised amount on release and fundraiser ([30243ed](https://github.com/funmusicplace/mirlo/commit/30243ed94ba98929bce8c7991d2523a4222e1b8b))
* **fundraisers:** slug, visibility, pledge and release-form audit fixes ([ff0866d](https://github.com/funmusicplace/mirlo/commit/ff0866d6f9391672399e31ae6d93f91a3898b269))
* prevent location dropdown from breaking mobile artists layout ([fd5d9d6](https://github.com/funmusicplace/mirlo/commit/fd5d9d6dc85979fe1887e34e79044fb7a6f82955))

## [1.2.0](https://github.com/funmusicplace/mirlo/compare/v1.1.0...v1.2.0) (2026-11-10)


### Features

* **api:** add userId and shipping address to active subscribers ([da07c2f](https://github.com/funmusicplace/mirlo/commit/da07c2f663bc7449a0933f71d2c48308baae1da1))
* centered design for the track page and for single track releases ([9cf8fec](https://github.com/funmusicplace/mirlo/commit/9cf8fec11d27079ea8718360d4474075b33ead65))
* **labels:** show the impact and clear payees when a label is removed ([f237eb9](https://github.com/funmusicplace/mirlo/commit/f237eb9f2c74309b51a72f3830c9da7e59866118))
* **posts:** tier picker with presets, new posts copy last audience ([bbdd2ad](https://github.com/funmusicplace/mirlo/commit/bbdd2ad9d2d701d65fe074d19c2267cf42c325d5))
* **supporters:** highlight new supporters and add table sorting ([395d15b](https://github.com/funmusicplace/mirlo/commit/395d15b0774c812fb567ea9d8dbef5c31abed030))


### Bug Fixes

* **activitypub:** notify artists only on a follower's first Follow ([abb6e51](https://github.com/funmusicplace/mirlo/commit/abb6e51e01d3160fd3dd3b7eed3ab5bd8e049e56))
* **activitypub:** only drop a follower when their account is deleted ([58596aa](https://github.com/funmusicplace/mirlo/commit/58596aa1ece472e72560b2dede28858bca53537a))
* **activitypub:** resolve follower inbox before storing the follow ([a328485](https://github.com/funmusicplace/mirlo/commit/a328485b3a47d26fddff589f790603900bd56c80))
* **activitypub:** route WebFinger lookups through Fedify to block SSRF ([3d3fec0](https://github.com/funmusicplace/mirlo/commit/3d3fec03d077d5a425bb90acb84a569b5e4d511a))
* **api:** break trackGroups order ties with id so pages stay stable ([3860d55](https://github.com/funmusicplace/mirlo/commit/3860d55b9bf01627c712375a6226d4d8596ebdbb))
* **api:** break trackGroups order ties with id so pages stay stable ([32a40eb](https://github.com/funmusicplace/mirlo/commit/32a40eb879de797b3d72615e8939f9347beacea6))
* **artists:** keep thank-you notes private and sanitise them on save ([75f0915](https://github.com/funmusicplace/mirlo/commit/75f09155c3611066d4eb6ff293f51621d7414fb9))
* **auth:** end other sessions when a password reset ([34f5e85](https://github.com/funmusicplace/mirlo/commit/34f5e8524ab70e7b2dfd4437ab78d464f5358fa0))
* **auth:** limit wrong email-code guesses per address ([6719c45](https://github.com/funmusicplace/mirlo/commit/6719c45e03977bc66228b5c8c97d5ef65ff1adf2))
* **auth:** stop HTML injection via password-reset redirectClient ([a882d79](https://github.com/funmusicplace/mirlo/commit/a882d79b79cdf6900f7434cd7f126b6d88d90238))
* **checkout:** match loading skeletons and Stripe field spacing ([d9570e1](https://github.com/funmusicplace/mirlo/commit/d9570e1be4bfd214aed0a460980df0ecf682af90))
* **fundraisers:** charge pledges in the currency they were quoted in ([4740d3b](https://github.com/funmusicplace/mirlo/commit/4740d3b74cb0432e727828a191446d5d6b9a9600))
* **fundraisers:** charge pledges on their saved card, account and currency ([8ede509](https://github.com/funmusicplace/mirlo/commit/8ede509f33302632d192176136e276df2c936b9f))
* let release buyers download each track once it's out ([b0e5b6e](https://github.com/funmusicplace/mirlo/commit/b0e5b6eacc5acfdb7e0460347f4f2280b7883596))
* **logs:** mask email provider secrets and redact tokens from logs ([0b794ab](https://github.com/funmusicplace/mirlo/commit/0b794ab80d3c80714c42a23608b199e61085937f))
* **logs:** mask email provider secrets and redact tokens from logs ([86a300f](https://github.com/funmusicplace/mirlo/commit/86a300f149dc2ce9af933f9bbc4dc881f41bdf68))
* mark tracks as playable for release buyers and the artist ([851cae2](https://github.com/funmusicplace/mirlo/commit/851cae222010647d503daf520b552b3edb991e0b))
* **merch:** apply the subscriber merch discount at checkout ([68132e5](https://github.com/funmusicplace/mirlo/commit/68132e57db32945e71c3613784dbd2f410b6454f))
* **merch:** leave shipping out of Mirlo's platform fee ([be2bb17](https://github.com/funmusicplace/mirlo/commit/be2bb17e1e82f6e29e2d5fa4fad1b19eaa77659f))
* **merch:** offer the EU shipping rate in all 27 EU countries ([ad20423](https://github.com/funmusicplace/mirlo/commit/ad204234146aef0b5c9a7a4aaea86cf991507906))
* **merch:** stop the buy form adding EU countries to the cached merch ([d9bee36](https://github.com/funmusicplace/mirlo/commit/d9bee3632ab632be97ee2af378f810c81e74b1cd))
* **pledges:** stop the setup status check rewriting the pledge ([9159908](https://github.com/funmusicplace/mirlo/commit/915990895c0085bcb5adc376f5501cb1060d2936))
* **purchase:** cap subscriber discounts at 100% ([bead202](https://github.com/funmusicplace/mirlo/commit/bead20237147cb5deb57ade39a6a1927ed88a007))
* **purchase:** only accept http(s) success URLs ([b3ffd19](https://github.com/funmusicplace/mirlo/commit/b3ffd19d009cfdb51039798f9ab218086846e9f3))
* **purchase:** read buyer messages from the checkout, not Stripe ([1b439aa](https://github.com/funmusicplace/mirlo/commit/1b439aabffef6501d7b308213feef5149aec1e37))
* show Download instead of Buy to anyone who owns the release ([ff326f9](https://github.com/funmusicplace/mirlo/commit/ff326f9d4996b37269b540fda8e1bfaeac806b77))
* stop track downloads failing while another zip is being prepared ([c570f32](https://github.com/funmusicplace/mirlo/commit/c570f32c5efe4d6b5f4afce10c920d682c319f11))
* **subscribers:** gate imports on trust and hide supporter account names ([da43ac3](https://github.com/funmusicplace/mirlo/commit/da43ac395bff67f7253b0a59521c6f42f7ee6329))
* **subscriptions:** grant auto-purchase albums on publish ([18100c6](https://github.com/funmusicplace/mirlo/commit/18100c6803cbd37453caec5adfb908d4aa232683))
* **subscriptions:** ignore redelivered invoice.paid webhooks ([b2f6fd3](https://github.com/funmusicplace/mirlo/commit/b2f6fd3c8c8ecd2cb0471d3ed92b8712bd3942b1))
* **subscriptions:** record failed renewals and email the subscriber ([7e3a496](https://github.com/funmusicplace/mirlo/commit/7e3a49685140b349bfc6ad45ec47414d85339937))
* **subscriptions:** record invoice.paid writes in one transaction ([ac8c56e](https://github.com/funmusicplace/mirlo/commit/ac8c56e22e151f3352cb09d53de3942d78248803))
* **unfollow:** require a signed token for email unsubscribe links ([882c539](https://github.com/funmusicplace/mirlo/commit/882c539d043d3fca7381c5fbcbd1bc39879807a1))
* **unfollow:** stop double-encoding the email in unsubscribe links ([61d6a7a](https://github.com/funmusicplace/mirlo/commit/61d6a7ae949f44ca3e334121c2c21454ab408a54))

## [1.1.0](https://github.com/funmusicplace/mirlo/compare/v1.0.0...v1.1.0) (2026-11-01)


### Features

* add custom splash screen fields to the admin general settings ([d686201](https://github.com/funmusicplace/mirlo/commit/d6862017d0403a0ca84eb93ae3246551a59d2ab7))
* add custom splash screen settings, image storage and route ([3e2c1d9](https://github.com/funmusicplace/mirlo/commit/3e2c1d9e7bf256914bf8ad106313958ef26f6973))
* **canimus:** enable fetching of full catalog in canimus format for owned clients ([4cdf278](https://github.com/funmusicplace/mirlo/commit/4cdf278c622bc050cad482688fd4a3ab4671bd8f)), closes [#2515](https://github.com/funmusicplace/mirlo/issues/2515)
* keep the current album cover until the new one is processed ([9b62e6b](https://github.com/funmusicplace/mirlo/commit/9b62e6b305734fdd65a4f7769527f4f47c996a29))
* keep the current avatar and banner until the new one is processed ([d04d788](https://github.com/funmusicplace/mirlo/commit/d04d788249d7b51ca5adb67dad92e9be8ed0c209))
* let UploadContext follow an image job without showing it in the upload panel ([848173a](https://github.com/funmusicplace/mirlo/commit/848173aad81cc33a726ef550bfde1f72da436706))
* reorder tiers ([9c7bdb6](https://github.com/funmusicplace/mirlo/commit/9c7bdb6f90ef8d7d430372dd33a41fa8cb5cfe63))
* reorder tiers ([52de345](https://github.com/funmusicplace/mirlo/commit/52de345081a981e3d634c61560cf6a36bd513945))
* rework the release page layout ([975fcc9](https://github.com/funmusicplace/mirlo/commit/975fcc97fcb8fa1d6674da8bb5b5a9ad62bda505))
* rework the track release page layout ([e127721](https://github.com/funmusicplace/mirlo/commit/e1277217f28fff67e5cb6b83b63910707794f9f8))
* show recommendations as a scrollable row of covers ([430bb80](https://github.com/funmusicplace/mirlo/commit/430bb80b1c6bcb562fb1c1ba4280b237e7433ed5))
* show release downloadable files as chips to clean up UI ([aa6291b](https://github.com/funmusicplace/mirlo/commit/aa6291b5f20876ea1be6c0005d43ba885e8c1c9f))
* show the custom splash screen on the home page ([024cffc](https://github.com/funmusicplace/mirlo/commit/024cffcac7639b3340ca26651b623e7e7df0e541))
* **translation:** add translation to our e-mail templates ([bd230a3](https://github.com/funmusicplace/mirlo/commit/bd230a388697e87530f1d63d8b38f8a1774c50e6)), closes [#341](https://github.com/funmusicplace/mirlo/issues/341)


### Bug Fixes

* **activitypub:** don't serve scheduled posts or draft releases ([177c4db](https://github.com/funmusicplace/mirlo/commit/177c4db90658d413ad150dc9e2493fc3b5415b32))
* add CI step to check commits ([96ee721](https://github.com/funmusicplace/mirlo/commit/96ee721e76e36daefaad43d2bc641b04ff1a2842))
* add CI step to check commits ([e078358](https://github.com/funmusicplace/mirlo/commit/e078358d25a36cacf223acf7e8cedabd5fb9d803))
* **ap:** count outbox items without building the feed, drop read transaction ([42f3b16](https://github.com/funmusicplace/mirlo/commit/42f3b16dcbe12bed89e79c98e531f5d88db7cb9e))
* **ap:** hide the activity+json alternate from Discord so previews show covers ([09160a6](https://github.com/funmusicplace/mirlo/commit/09160a68bca8846ea5c0c9ee41aaa5ce568da98d))
* **ap:** page the outbox across posts and releases, upgrade Fedify for error handling ([1e2c0c2](https://github.com/funmusicplace/mirlo/commit/1e2c0c27bfbd733ca6aa1953c0de648c625bf075))
* **artists:** hide draft releases in public subscription tiers ([b9dfa6e](https://github.com/funmusicplace/mirlo/commit/b9dfa6e9057848a8870d5f5f5248e8097da54e56))
* **audio:** retry track processing when object storage is briefly unavailable ([e18b864](https://github.com/funmusicplace/mirlo/commit/e18b864494705d4528875397d20993b8c826e872))
* **auth:** stop playtokens working as sessions; look up JWT users by id and email ([8511d94](https://github.com/funmusicplace/mirlo/commit/8511d9401cd2ee0fee17c586f1c654e55b51b423))
* broken play link and layout of embedded tracks in post emails ([c02cf37](https://github.com/funmusicplace/mirlo/commit/c02cf37a21448eadc777c29e31c40193d1001d8f))
* broken play link and layout of embedded tracks in post emails ([b862379](https://github.com/funmusicplace/mirlo/commit/b862379d2d49ab62f98bb56f847bfdb062eb6f9b))
* **canimus:** better handling of deleted content and better data filling ([4a2444d](https://github.com/funmusicplace/mirlo/commit/4a2444d05b062b5fbbcbe97dede7de5cbc225add))
* **canimus:** two issues with enabled artists in canimus feed ([f74781e](https://github.com/funmusicplace/mirlo/commit/f74781e21c3e9ba3c01766ab97eab030c4524816))
* **canimus:** various small fixes to how canimus gets loaded ([6021e4b](https://github.com/funmusicplace/mirlo/commit/6021e4b5f8466ae86b1beaf6d5cfcdb55140b970))
* **ci:** translations forgot to enable corepack ([b38ac2b](https://github.com/funmusicplace/mirlo/commit/b38ac2bd87cca2895dbac29d824b3a6886b426c7))
* **ci:** translations forgot to enable corepack ([2f045c0](https://github.com/funmusicplace/mirlo/commit/2f045c057334fba1bfcb45079731f0e9723ab9dc))
* **clients:** add the ability to change a client's name ([14b8890](https://github.com/funmusicplace/mirlo/commit/14b88900bb97aa20256e3be94de7f34291272443))
* **clients:** clean up admin clients table visually ([6e30cb3](https://github.com/funmusicplace/mirlo/commit/6e30cb359fbe719725a0325c5812de83c5583cbc))
* crash on pages with dates when French (France) or Spanish (Argen… ([2ab5fee](https://github.com/funmusicplace/mirlo/commit/2ab5fee826f21520a7590544713ba88f9597b95c))
* crash on pages with dates when French (France) or Spanish (Argentina) is active ([4569f70](https://github.com/funmusicplace/mirlo/commit/4569f700aa9c90f8be196e0845d1524ce5538369))
* **downloads:** block draft and pre-order downloads, published recs only ([919895b](https://github.com/funmusicplace/mirlo/commit/919895b1b6d4a5e9627ed668d3f6bf00f838d5b6))
* **fundraisers:** lock pledge charging so overlapping runs can't double-charge ([e251559](https://github.com/funmusicplace/mirlo/commit/e2515599be2e8126a9b246de12eda8e0bb6a42c0))
* **i18n:** show the track upload error message instead of its key ([27dfbd8](https://github.com/funmusicplace/mirlo/commit/27dfbd8e8bf301afc084d148a787db92119d4c03))
* **images:** clean up orphaned images ([d84e134](https://github.com/funmusicplace/mirlo/commit/d84e13473527fab181b0b150db0b9a62a0dfd46c))
* **interop:** better interoperability language ([a3dfd3b](https://github.com/funmusicplace/mirlo/commit/a3dfd3bf92b8f140038ecf78662d86c8cb0df19b)), closes [#2516](https://github.com/funmusicplace/mirlo/issues/2516)
* **metadata:** generate more concrete metadata for tracks ([63baca4](https://github.com/funmusicplace/mirlo/commit/63baca44c16b5c685f49a14901a8b2f589ba1b4d))
* **metadata:** generate more concrete metadata for tracks ([d5c1507](https://github.com/funmusicplace/mirlo/commit/d5c1507854d9bf339d03c63b35e981b9b05049c8)), closes [#830](https://github.com/funmusicplace/mirlo/issues/830)
* **metadata:** keep the uploaded file's copyright over the track license ([#830](https://github.com/funmusicplace/mirlo/issues/830)) ([7664444](https://github.com/funmusicplace/mirlo/commit/7664444b4fb06bf7d99d269c875049ed343a7ac9))
* only paid subscribers see the manage subscription button ([abdea19](https://github.com/funmusicplace/mirlo/commit/abdea19a661148bdad48f2ab9e6acb97e641d536))
* **parseIndex:** don't embed full post content in artist hydration ([efe4284](https://github.com/funmusicplace/mirlo/commit/efe4284d58e3e8e4abd7fdfddd9e90c988f31bd2))
* **parseIndex:** version og:image URLs and hydrate a slim artist on release and post pages ([e0c8675](https://github.com/funmusicplace/mirlo/commit/e0c8675886bc577232d4ce32c67281332046642b))
* **pos:** credit card-reader sales to the buyer's email, not the operator ([d4eb436](https://github.com/funmusicplace/mirlo/commit/d4eb436dcce3f2c04128e7f5467a96bb600ac1fe))
* **pos:** refuse reader subscriptions without email; drop dead supporters query ([f2616b2](https://github.com/funmusicplace/mirlo/commit/f2616b2ff592b0c928eefd6c39aeaa575922635e))
* **posts:** check paid post access per post, ignore cancelled subs ([8f3f89b](https://github.com/funmusicplace/mirlo/commit/8f3f89bdc9f85ba618c97858eabfa7282f46221c))
* **posts:** don't upload when no image picked; better logging ([a9357b3](https://github.com/funmusicplace/mirlo/commit/a9357b30242f6a8b0a9e4733f9aad5ba87403157))
* **posts:** email paying subscribers even if their email is unconfirmed ([dc09e85](https://github.com/funmusicplace/mirlo/commit/dc09e85313b7bce390cea28eb5dff3e26a9f23f1))
* **posts:** email paying unconfirmed subscribers, add post email resend ([7c7a5c7](https://github.com/funmusicplace/mirlo/commit/7c7a5c7df7479a04f382b7065d558ca5e277dcb4))
* preview the new avatar, banner or cover while it is processed ([5edc721](https://github.com/funmusicplace/mirlo/commit/5edc721a8c4f67871d6b6c4a41502a992927490b))
* **privacy:** stop email/purchase lookups via testOwns, download errors and testExistence ([b2a17b5](https://github.com/funmusicplace/mirlo/commit/b2a17b5adfc6057e4387957209cbc1175b71e129))
* **purchase:** don't switch a subscriber's tier when a hosted checkou… ([fc1d980](https://github.com/funmusicplace/mirlo/commit/fc1d98014b86af097eb665a65c5fba0d19f788e7))
* **purchase:** don't switch a subscriber's tier when a hosted checkout is created ([0c61cae](https://github.com/funmusicplace/mirlo/commit/0c61caeae5e860c9d62975e6757ec90a0b875c7b))
* **purchase:** only sell releases and tracks the artist has put up for sale ([7222f08](https://github.com/funmusicplace/mirlo/commit/7222f08cb027c4df2280bfc813a9bf4c35a1dd94))
* reject image uploads with no file or over the size limit ([25657e7](https://github.com/funmusicplace/mirlo/commit/25657e7b4a33fad97383428ece068a750bac26f4))
* reopen fundraiser on failed charge, guard POS guest subscriptions ([c9d8417](https://github.com/funmusicplace/mirlo/commit/c9d8417dfa06f2eb6d616936d10196f18da9ada2))
* say when an image failed to process in the upload panel ([5807b27](https://github.com/funmusicplace/mirlo/commit/5807b271533714f257d7662b70fe9bcf9680619c))
* **security:** block nested track-artist writes, req reset token, accept only plain queries ([59cdd09](https://github.com/funmusicplace/mirlo/commit/59cdd09802af6eb5672b7445dab03a9f431b21bc))
* **security:** scope release and merch reordering to the artist ([5641803](https://github.com/funmusicplace/mirlo/commit/5641803ebec6677c1348d44d387a2031d3472ca6))
* **security:** scope tier releases and free downloads to allowed albums ([fc3c87d](https://github.com/funmusicplace/mirlo/commit/fc3c87d61f0424a94feb46108add3b1df4ac2cd0))
* **security:** stop serving FLAC masters from public routes ([53543fe](https://github.com/funmusicplace/mirlo/commit/53543fe0ccf528d9dafa216a965f9980512c580b))
* **security:** stop serving original FLAC masters via public audio route and stream segment names ([1f4fb41](https://github.com/funmusicplace/mirlo/commit/1f4fb41f3ae82a619e1e356bda134503e0fc784b))
* **seo:** keep drafts and private merch out of pages, widgets, oEmbed ([b8e12c2](https://github.com/funmusicplace/mirlo/commit/b8e12c2406256f3b2484bf1990a64f5d08d5e9d7))
* **static:** don't log aborted file downloads as errors ([79087b9](https://github.com/funmusicplace/mirlo/commit/79087b9890c61a458e984db5bd30b8b5b32320fc))
* **storybook:** fix storybook tests ([831b958](https://github.com/funmusicplace/mirlo/commit/831b9584408fc677d94aa7c68a087296de535820))
* **subscribers:** include created/updated dates and tier id in supporter CSV export ([fde2b9f](https://github.com/funmusicplace/mirlo/commit/fde2b9f26e773b6831348504e52e2aabf4dacae8))
* **subscribers:** include ended subscriptions only when includeEnded is passed ([4463f7d](https://github.com/funmusicplace/mirlo/commit/4463f7d06ed5172a016d563ffbb27c9801ce0d1a))
* **subscribers:** show supporter CSV amounts in currency units instead of cents ([c36f5c2](https://github.com/funmusicplace/mirlo/commit/c36f5c208de04584623ef00d4b9710cb0bfc5b64))
* **subscribers:** supporter CSV includes ended subscriptions with status ([b257e0a](https://github.com/funmusicplace/mirlo/commit/b257e0a41163c1ad405bfdb5b4ef1f03a7ef787c))
* **subscriptions:** bill tier upgrades and keep date, releases and history across switches ([d09245f](https://github.com/funmusicplace/mirlo/commit/d09245f95d5fc534029f615a8ca0246acecbe088))
* **subscriptions:** handle credit-paid and early switch invoices ([3ee0a17](https://github.com/funmusicplace/mirlo/commit/3ee0a1799045b4c090264a5164a1a385fec814a3))
* **subscriptions:** never switch tiers when a checkout starts; credit unused time ([8ad5d03](https://github.com/funmusicplace/mirlo/commit/8ad5d03d51e13d6eb3f1707c356563f986b1ed11))
* **subscriptions:** stop guest checkout from taking over a subscriber's sub ([40e27d4](https://github.com/funmusicplace/mirlo/commit/40e27d443ea29a09a0f41f0719d9f9201b4464ae))
* **subscriptions:** track each sub's Stripe account, warn on payee change ([1338a98](https://github.com/funmusicplace/mirlo/commit/1338a98e3cd4bbed3ecf1892fc21d896b5ec80e9))
* **support:** remove public supporters, return totals only per release, scope release filter ([104105b](https://github.com/funmusicplace/mirlo/commit/104105b2a4952fdc37ae8c6bc3ed94d7caa39a4c))
* **tracks:** hide tracks of draft and scheduled releases ([9dbdf5c](https://github.com/funmusicplace/mirlo/commit/9dbdf5c2a89a1bfb79da85d46606c5e0163a611d))
* **tracks:** only update track artists that belong to the track ([baff7f6](https://github.com/funmusicplace/mirlo/commit/baff7f683b155d516a45703f8417d0edfbfb8bf2))
* **translation:** keep each email in one language and show the charged currency ([#341](https://github.com/funmusicplace/mirlo/issues/341)) ([0507251](https://github.com/funmusicplace/mirlo/commit/0507251c0c5a750659466a9c172b0525b6a2b7b1))
* **translation:** only sync browser language to the profile when none is set ([#341](https://github.com/funmusicplace/mirlo/issues/341)) ([af5a54c](https://github.com/funmusicplace/mirlo/commit/af5a54c17b05bad5ef43f0b4583222c89e8062b7))
* **webhooks:** reject Stripe webhooks without a valid signature ([8e8b208](https://github.com/funmusicplace/mirlo/commit/8e8b20839d567b98c612f69eb64364d329e31d29))


### Performance Improvements

* **images:** trim variants, drop upload sleeps, move SightEngine to its own queue ([c0e7406](https://github.com/funmusicplace/mirlo/commit/c0e74067931aa1da84fcc74d9202029e4123f43a))
