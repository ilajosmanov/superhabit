module.exports = function (api) {
  const production = api.cache.using(() => process.env.NODE_ENV === 'production');
  return {
    presets: [
      [
        'babel-preset-expo',
        {
          'react-compiler': { panicThreshold: production ? 'none' : 'all_errors' },
        },
      ],
    ],
    plugins: [['inline-import', { extensions: ['.sql'] }]],
  };
};
