// The test file and the API layer it drives live in ../reference_code, exactly
// as they do in the frontend repository. Nothing is copied or altered: this
// config only tells Jest where they are and how to load them outside the app.
const path = require("path");

const referenceCode = path.resolve(__dirname, "..", "reference_code");

module.exports = {
  rootDir: referenceCode,
  roots: [path.join(referenceCode, "src")],
  testMatch: ["**/src/services/api.live.test.js"],
  testEnvironment: "node",
  // The sources are ES modules written for a bundler; compile them for Node.
  transform: {
    "^.+\\.js$": [
      require.resolve("babel-jest"),
      {
        babelrc: false,
        configFile: false,
        presets: [[require.resolve("@babel/preset-env"), { targets: { node: "current" } }]],
      },
    ],
  },
  // `axios` is imported from files outside this folder; always use this
  // folder's copy (the same mapping the frontend's own Jest config uses).
  moduleNameMapper: {
    "^axios$": path.join(__dirname, "node_modules", "axios", "dist", "node", "axios.cjs"),
  },
  modulePaths: [path.join(__dirname, "node_modules")],
  testTimeout: 90000,
  verbose: true,
};
