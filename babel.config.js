module.exports = function (api) {
  api.cache(true);
  return {
    presets: [
      [
        'babel-preset-expo',
        {
          jsxImportSource: 'nativewind',
          // nativewind/babel bundles react-native-reanimated/plugin (worklets)
          worklets: false,
        },
      ],
      'nativewind/babel',
    ],
    plugins: [['inline-import', { extensions: ['.sql'] }]],
  };
};
