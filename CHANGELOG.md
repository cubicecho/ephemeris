# 1.0.0 (2026-11-29)

* feat!: sign in through @better-auth/sso, with providers kept by the pairing plugin ([a17812a](https://github.com/cubicecho/ephemeris/commit/a17812a1e5ff60aa06afe570d18b5555e3607e91))

### Bug Fixes

* **app:** forget the cached entries on sign-out ([873a88e](https://github.com/cubicecho/ephemeris/commit/873a88e4df59c9be0e82ed95f09da15ffd70fc63))
* **app:** give the signing-in screen a heading and one status ([db9bd89](https://github.com/cubicecho/ephemeris/commit/db9bd897edc20cfc7785d9e26bdaaf622dc60431))
* **app:** handle a save that fails instead of leaving the rejection unhandled ([b376de4](https://github.com/cubicecho/ephemeris/commit/b376de4efd4f4de849c449aea9f3efb63328720e))
* **app:** reinstall cubeui radio-group for the 40px strip, and drop the touchTarget workaround ([a451665](https://github.com/cubicecho/ephemeris/commit/a45166597776a23fc8b3603719e098ea9030cf36)), closes [cubeui#540](https://github.com/cubeui/issues/540) [cubeui#541](https://github.com/cubeui/issues/541)
* **ci:** find the next version in semantic-release's current dry-run output ([2d49ad9](https://github.com/cubicecho/ephemeris/commit/2d49ad984ec99770f36eaf5d78ebe72813524cf6))
* **db:** leave TLS alone for .lan, .local, .internal and .home.arpa hosts ([8ed0f53](https://github.com/cubicecho/ephemeris/commit/8ed0f53e4a07cb2e838a6b26e5e0cb09f3c75b67))
* let a clean install resolve with TypeScript 7 ([56a5604](https://github.com/cubicecho/ephemeris/commit/56a56042ca73ea02adf63ed451286da4afb474fb))
* pass BETTER_AUTH_SECRET and JWT_SECRET to the container separately ([1556bd7](https://github.com/cubicecho/ephemeris/commit/1556bd79fe465d4486240388e58fff4ee0ae0352))
* refuse the example and short JWT secrets in production ([3018bed](https://github.com/cubicecho/ephemeris/commit/3018bed3c2a57d56eecbd6bd638506d6ba1794c1))
* restore the build:app script the Dockerfile runs ([c7ecc01](https://github.com/cubicecho/ephemeris/commit/c7ecc014cd5417508b413dda0d3c77a52b2d7888))
* say a day failed to load instead of drawing it as unwritten ([be2316e](https://github.com/cubicecho/ephemeris/commit/be2316e4d3e3b7499141b7adbc1fa71fac5a62f9))

### Features

* a minimal daily journaling app ([d98e448](https://github.com/cubicecho/ephemeris/commit/d98e448aecd644930a5a35d2c8f826063280b39c))
* **app:** a Settings page that lists the sign-in providers and pairs and unpairs them ([c649683](https://github.com/cubicecho/ephemeris/commit/c649683c2cc59780fb95850a6c2a72eddf446672))
* **app:** sign in through an OIDC provider, and pair one from the login page ([2e4818a](https://github.com/cubicecho/ephemeris/commit/2e4818a196516438705fb892668728b28729632e))
* **db:** an sso_providers table for OIDC providers ([df2df0d](https://github.com/cubicecho/ephemeris/commit/df2df0da65e05379f0c229652cb0adba41684a2e))
* **db:** wait for Postgres with backoff, close the pool, type the client ([195b3fd](https://github.com/cubicecho/ephemeris/commit/195b3fd1aa222253dc621aec3097a7bda0441da0))
* draw mood as a red-to-green spectrum ([88cc755](https://github.com/cubicecho/ephemeris/commit/88cc755adf3390fb6264bd3f9863260b4f0380d1))
* move the frontend to the current cubeui ([e859a76](https://github.com/cubicecho/ephemeris/commit/e859a765668ea09324a27a576ff7978611cf2baf))
* **server:** bound every GraphQL operation by page size, depth, aliases and cost ([615c2d9](https://github.com/cubicecho/ephemeris/commit/615c2d9b2edc27386ea99df496cdd8618883cda3))
* **server:** throttle sign-in by client address as well as by email ([48b65f3](https://github.com/cubicecho/ephemeris/commit/48b65f36815ebc248780c5a158eb26943a583b66))
* sign in through better-auth, with OIDC and provider pairing ([d1182e1](https://github.com/cubicecho/ephemeris/commit/d1182e1c859393873431a2e1a6dfe712947bfb8f))

### BREAKING CHANGES

* existing sessions are invalidated, so everyone signs in
  again after upgrading. The sign-in operations are renamed:
  requestMagicLink is now signInMagicLink and verifyMagicLink is now
  magicLinkVerify. BETTER_AUTH_SECRET replaces JWT_SECRET (still read as a
  fallback).
* the environment provider's redirect URI moves from
  <SERVER_URL>/api/auth/callback/oidc to <SERVER_URL>/api/auth/sso/callback/oidc.
  Register the new one at the provider; the server prints it at boot.
  OIDC_CLIENT_SECRET is now required with OIDC_ISSUER: @better-auth/sso has no
  public-client sign-in, so preflight refuses an issuer without a secret.
