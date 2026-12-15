# Hearth

Hearth is an Expo React Native family-finance app with a Firebase Cloud
Functions backend. Native features require an EAS development build; Expo Go is
not supported.

## First-time setup

Install the mobile and Cloud Functions dependencies:

```bash
npm install
npm --prefix functions install
```

Log in to the Expo account linked to this project:

```bash
npx eas-cli@latest login
```

## Run the app locally

Start the Expo development server:

```bash
npm start
```

Start it with a specific platform:

```bash
npm run android
npm run ios
npm run web
```

To clear Expo's cache while starting:

```bash
npx expo start --clear
```

## Build a development client with EAS

Build Android:

```bash
npx eas-cli@latest build --platform android --profile development
```

Build iOS:

```bash
npx eas-cli@latest build --platform ios --profile development
```

Install and run the latest compatible development build:

```bash
npx eas-cli@latest build:run --platform android --profile development
```

## Build preview and production apps with EAS

Build an internal preview:

```bash
npx eas-cli@latest build --platform android --profile preview
npx eas-cli@latest build --platform ios --profile preview
```

Build for production:

```bash
npx eas-cli@latest build --platform android --profile production
npx eas-cli@latest build --platform ios --profile production
```

Build both production platforms together:

```bash
npx eas-cli@latest build --platform all --profile production
```

## Submit a production build

Submit the latest Android production build:

```bash
npx eas-cli@latest submit --platform android --profile production --latest
```

Submit the latest iOS production build:

```bash
npx eas-cli@latest submit --platform ios --profile production --latest
```

## Checks and tests

Run the mobile checks:

```bash
npm run lint
npm run typecheck
npx jest
```

Run the Cloud Functions checks:

```bash
npm --prefix functions run lint
npm --prefix functions run typecheck
npm --prefix functions run build
npm --prefix functions exec jest
```

Start the Cloud Functions emulator:

```bash
npm --prefix functions run serve
```

## Useful EAS commands

Show project builds:

```bash
npx eas-cli@latest build:list
```

Show current EAS credentials:

```bash
npx eas-cli@latest credentials
```

Check the Expo project configuration:

```bash
npx expo config
```
