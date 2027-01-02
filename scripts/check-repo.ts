// What only this extension needs. `turbowarp-extension-tools repo check` runs first and checks
// what the whole family shares.
import {readFile} from 'node:fs/promises';
import {isExactDependencyPin, isReviewedFamilyCaret} from './dependency-pin.ts';

interface PackageMetadata {
  dependencies?: Record<string, string>;
}

interface RepoPolicy {
  exceptions: {
    thirdPartyBundle: boolean;
  };
}

const errors: string[] = [];

const packageMetadata = JSON.parse(await readFile('package.json', 'utf8')) as PackageMetadata;
const policy = JSON.parse(await readFile('repo-policy.json', 'utf8')) as RepoPolicy;
const readme = await readFile('README.md', 'utf8');
const notices = policy.exceptions.thirdPartyBundle
  ? await readFile('THIRD_PARTY_NOTICES.md', 'utf8')
  : '';

await checkThirdPartyBundle();

if (errors.length > 0) {
  throw new Error(`Repository policy check failed:\n- ${errors.join('\n- ')}`);
}

process.stdout.write('Repository policy is aligned.\n');

async function checkThirdPartyBundle() {
  const dependencies = Object.entries(packageMetadata.dependencies ?? {});
  if (!policy.exceptions.thirdPartyBundle) {
    if (dependencies.length > 0) {
      errors.push('repo-policy.json must record a thirdPartyBundle exception before adding a runtime dependency');
    }
    return;
  }
  if (dependencies.length === 0) {
    errors.push('repo-policy.json records a thirdPartyBundle exception but no runtime dependency is bundled');
  }
  for (const [name, range] of dependencies) {
    let noticePin = range;
    if (isReviewedFamilyCaret(name, range)) {
      // CI installs with the frozen lockfile; notices describe the installed artifact.
      const installed = JSON.parse(await readFile(`node_modules/${name}/package.json`, 'utf8')) as {
        name?: string;
        version?: string;
      };
      if (installed.name !== name || typeof installed.version !== 'string' ||
          !isExactDependencyPin(name, installed.version)) {
        errors.push(`Installed dependency ${name} must report its exact package version`);
        continue;
      }
      noticePin = installed.version;
    } else if (!isExactDependencyPin(name, range)) {
      errors.push(`package.json dependency ${name} must use an exact pin or a reviewed family caret range`);
    }
    if (!notices.includes(name)) {
      errors.push(`THIRD_PARTY_NOTICES.md must record ${name}`);
    }
    if (!notices.includes(noticePin)) {
      errors.push(`THIRD_PARTY_NOTICES.md must record the pinned ${name} version ${noticePin}`);
    }
  }
  if (!readme.includes('THIRD_PARTY_NOTICES.md')) {
    errors.push('README.md must link THIRD_PARTY_NOTICES.md');
  }
}

