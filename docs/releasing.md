# Releasing a new version

A release is an installer on the [releases page](https://github.com/digitalintent/blsc-ar-exhibit/releases) that BLSC staff download themselves. It's made from `main`, so merge only what is ready. The `production` branch always holds the version staff have. Nobody pushes to it by hand.

## Make a release

1. On the releases page, click **Draft a new release**.
2. Under **Choose a tag**, type the new version and choose **Create new tag on publish**. Leave the target on `main`. For the number, take the last release and raise:
   - the last part for fixes (`v1.2.3` → `v1.2.4`)
   - the middle part for something new (`v1.2.3` → `v1.3.0`)
   - the first part for a big change (`v1.2.3` → `v2.0.0`)
3. Write what changed, in words BLSC staff will understand. How to install it is added for you. **Save draft** keeps it for later, and nothing happens yet.
4. When it's ready, click **Publish release**.

The release is marked as a pre-release while every check runs and the installer is built, installed and used on a clean Windows machine. Follow it under **Actions → Release**. If everything passes, the installer is attached, `production` moves up to the release, and it becomes the latest version.

Then tell BLSC there's a new version. Nothing updates by itself.

The version number lives only in the tag. Don't change it in `package.json`.

## If it fails

The release stays a pre-release, and staff still get the previous version. Fix the problem on `main`, then make a new release with the next number, and delete the failed one. If the failure had nothing to do with our code, such as GitHub being down, use **Re-run failed jobs** instead.

## Trying a release first

The test machine has no camera or projector. After changing anything about the camera, the browser or the screen, try the installer on a real computer first. Two ways:

- Tick **Set as a pre-release** in the draft. It gets its installer, but staff don't see it and `production` doesn't move. If it's good, release the same thing again with the next number.
- Run **Actions → Installer → Run workflow** on any branch. The installer is at the bottom of the run's page. This also runs by itself on pull requests that change the installer (`packaging/`).

Other pull requests don't build the installer, so a problem there may only show up when you release. Run it by hand after a risky change to `ops/`, `server/` or the dependencies.

## If a bad version reaches staff

Staff can install the previous version over it. On GitHub, edit the previous release and tick **Set as the latest release**, so the staff link gives that one. Then fix the problem on `main` and release again. `production` only moves forward.

## Setting up the repository

Add a ruleset for `production` that blocks deletions and force pushes. The Release workflow creates the branch the first time.

## Try the package without the installer

```sh
pnpm build
pnpm package 0.0.0
```

This makes `packaging/dist/app`, on any OS. To make the installer from it, on Windows with [Inno Setup 6](https://jrsoftware.org/isinfo.php):

```sh
ISCC /DAppVersion=0.0.0 packaging\windows\installer.iss
```
