import {readdirSync} from "node:fs";
import {spawnSync} from "node:child_process";

const suites = ["core","special","release"];
const target = process.argv[2];
const coverage = process.argv.includes("--coverage");
if (target !== "all" && !suites.includes(target)) throw Error("Unknown test suite");
if (coverage && target !== "all")
  throw Error("Coverage floors are calibrated for the full suite: run `all --coverage`");
const files = (target === "all" ? suites : [target]).flatMap(name => {
  const dir = "test/" + name;
  const paths = readdirSync(dir,{recursive:true}).filter(p=>p.endsWith(".test.mjs")).sort();
  if (!paths.length) throw Error("No tests for "+name);
  return paths.map(p=>dir+"/"+p);
});
// Node 22/24 enforce all three floors in the same run as the release tests.
// Node 20 runs the identical file list through gate:compat without these flags.
const flags = coverage
  ? [
      "--experimental-test-coverage",
      "--test-coverage-include=src/**",
      "--test-coverage-lines=52",
      "--test-coverage-branches=70",
      "--test-coverage-functions=68",
    ]
  : [];
// Release tests intentionally rebuild generated artifacts and briefly write probe
// files; a parallel reader can otherwise see a partially written client bundle.
const result = spawnSync(process.execPath,["--test","--test-concurrency=1",...flags,...files],{stdio:"inherit"});
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
