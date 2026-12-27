## Breaking Changes

* **Enveloped Embed URL Responses and Audit Banner Update**
  - Description: Updated embed URL responses to be enveloped, migrated the audit banner UI to toast-style notifications, and removed modal note functionality ([6b2f638](https://github.com/sunndialcom/valmo/commit/6b2f638e)).
  - Migration Guide: Update any integrations relying on the modal note feature to use alternative workflows, and ensure embed URL consumers update their parsers to support the new enveloped response format.

## New Features

* **Background Script Metabase Card Fetching**
  - Description: Moved Metabase card fetching from the content script to a dedicated background script ([6224e55](https://github.com/sunndialcom/valmo/commit/6224e55d)) to improve security and simplify view layer logic.

## Improvements

* **Simplified Scanner Autofocus Logic**
  - Description: Updated scanner autofocus to arm exclusively on direct click and disarm on click away or tab out utilizing a route observer ([dcbc6a3](https://github.com/sunndialcom/valmo/commit/dcbc6a33)).

## Performance

* **Optimized Audit View DOM Mutations**
  - Description: Minimized unnecessary DOM mutations and prevented MutationObserver infinite loops by implementing element caching and conditional property updates ([8a206ad](https://github.com/sunndialcom/valmo/commit/8a206add), [c5a3f25](https://github.com/sunndialcom/valmo/commit/c5a3f255)).
