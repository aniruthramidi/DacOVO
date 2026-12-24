// 120Hz ProMotion: without CADisableMinimumFrameDurationOnPhone, iOS caps
// CADisplayLink-driven animation (React Native) at 60fps on ProMotion phones.
const { withInfoPlist } = require("@expo/config-plugins");
module.exports = function withProMotion(config) {
  return withInfoPlist(config, (cfg) => {
    cfg.modResults.CADisableMinimumFrameDurationOnPhone = true;
    return cfg;
  });
};
