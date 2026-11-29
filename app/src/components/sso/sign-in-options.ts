import { graphql } from '@/__generated__';

/**
 * What the sign-in page asks before it draws anything else: whether an address alone signs in, the OIDC providers to
 * offer, and whether this caller may pair one on a new instance. Readable signed out. One document, so the page asks
 * once.
 */
export const SignInOptions = graphql(`
  query SignInOptions {
    authConfig {
      secureLocalNet
      ssoProviders {
        providerId
        name
        signInUrl
      }
    }
    ssoSetup {
      canPair
      maxProviders
      setupWindowEndsAt
      providers {
        providerId
        source
      }
    }
  }
`);
