## New Features

* **Inbound Trip Dispatch**: Implement complete workflow for dispatching completed inbound trips with a single click, including DOM mutation observation, service layer orchestration, image upload, and print dialog. ([80cc9b4](https://github.com/sunndialcom/valmo/commit/80cc9b46), [59c35ac](https://github.com/sunndialcom/valmo/commit/59c35ac4))
* **Waybill Tracking Bridge**: Implement bidirectional messaging between Metabase waybill tables and Console's native tracking modal with focus restoration. ([884fc83](https://github.com/sunndialcom/valmo/commit/884fc830), [ad22088](https://github.com/sunndialcom/valmo/commit/ad22088b))
* **Batch Print Labels**: Add batch print label feature, bulk print capabilities, and type definitions for new content scripts (drs-closure, inventory, metabase). ([81e0c73](https://github.com/sunndialcom/valmo/commit/81e0c735), [01abeeb](https://github.com/sunndialcom/valmo/commit/01abeebf), [53e3564](https://github.com/sunndialcom/valmo/commit/53e35644))

## Improvements

* **Scanner Focus Management**: Refactor scanner focus logic to separate concerns, introduce dedicated event handlers, track submission source, and improve exception inventory scanner focus restoration. ([37da744](https://github.com/sunndialcom/valmo/commit/37da744e), [242cb0c](https://github.com/sunndialcom/valmo/commit/242cb0c2), [f16c228](https://github.com/sunndialcom/valmo/commit/f16c2285))
* **Ship-To Data Attribute**: Add `data-rvp-ship-to-address` attribute to shipper address element for improved testability and styling hooks. ([49a8f4e](https://github.com/sunndialcom/valmo/commit/49a8f4e6))
* **DRS Closure Import Path**: Fix relative import path for the DRS closure content script. ([eb8dadc](https://github.com/sunndialcom/valmo/commit/eb8dadc6))
* **Component Formatting**: Reformat object properties and arrays to use one item per line across print-label-button, error-toast, and tracking-modal components. ([9f1417a](https://github.com/sunndialcom/valmo/commit/9f1417a2))

## Bug Fixes

* **CI Build Workflow**: Fix CI build workflow by explicitly specifying the pnpm version. ([226045e](https://github.com/sunndialcom/valmo/commit/226045e4))

## Infrastructure

* **CI/CD and OTA Setup**: Add automated release and build workflows with CRX3 signing support, bumpversion configuration, pull request template, and enterprise deployment documentation. ([412aec0](https://github.com/sunndialcom/valmo/commit/412aec03), [b65bf4d](https://github.com/sunndialcom/valmo/commit/b65bf4da))
* **Gitignore Updates**: Exclude agent-related planning files and add clarifying comments to gitignore sections for Playwright and Automatiq files. ([9709e04](https://github.com/sunndialcom/valmo/commit/9709e040), [3c3fd95](https://github.com/sunndialcom/valmo/commit/3c3fd956), [61856cd](https://github.com/sunndialcom/valmo/commit/61856cd9))
* **Asset Cleanup**: Remove obsolete PDF files from data and test fixtures directories. ([80d366c](https://github.com/sunndialcom/valmo/commit/80d366c8))

## Documentation

* **Architecture Documentation**: Restructure README to emphasize security boundaries, feature completeness, and operational readiness, including vertical-slice layout and OTA release pipeline details. ([7995cf5](https://github.com/sunndialcom/valmo/commit/7995cf5e), [00b2d57](https://github.com/sunndialcom/valmo/commit/00b2d57d))

## Other

* **Address Clipping Test**: Add end-to-end test verifying address clipping behavior for mixed batches of short and long addresses and validating PDF output page counts. ([8b32366](https://github.com/sunndialcom/valmo/commit/8b323669))
