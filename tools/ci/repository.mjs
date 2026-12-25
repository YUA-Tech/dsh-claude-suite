import {readFileSync, writeFileSync} from "node:fs";

const slug = process.argv[2] || process.env.GITHUB_REPOSITORY;
if (!/^[\w-]+\/[\w.-]+$/.test(slug || "") || /\/\.{1,2}$/.test(slug))
  throw Error("Expected GitHub owner/repository");
const pkg = JSON.parse(readFileSync("package.json", "utf8"));
const base = "https://github.com/" + slug;
if (process.env.GITHUB_REF_TYPE === "tag" && process.env.GITHUB_REF_NAME !== "v" + pkg.version)
  throw Error("Release tag must match package.json");
pkg.repository = {type:"git", url:"git+" + base + ".git"};
pkg.homepage = base + "#readme";
pkg.bugs = {url:base + "/issues"};
writeFileSync("package.json", JSON.stringify(pkg, null, 2) + "\n");
