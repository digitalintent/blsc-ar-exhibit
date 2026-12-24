# Releasing a new version

A release is an installer on the [releases page](https://github.com/digitalintent/blsc-ar-exhibit/releases) that BLSC staff download themselves. Whatever is on `main` is what gets released, so merge only what is ready.

## Make a release

1. On GitHub, open **Actions → Release → Run workflow**. Leave the branch on `main`.
2. Choose what changed since the last release: **fix** (1.2.3 → 1.2.4), **feature** (1.2.3 → 1.3.0) or **major** (1.2.3 → 2.0.0). The very first release is always 1.0.0.
3. Press **Run workflow**.

It runs every check, builds the installer, and installs and uses it on a clean Windows machine. If everything passes, it's published straight away. If anything fails, nothing is published: fix it on `main` and run it again.

Then tell BLSC there's a new version. Nothing updates by itself.

## What isn't tested

The test machine has no camera or projector. After changing anything about the camera, the browser or the screen, try the installer on a real computer before releasing. Every pull request that affects the installer has one to download, at the bottom of its **Installer** run.

## If a release is bad

Staff can install the previous version over it. Delete the bad release on GitHub so nobody else downloads it, but keep its tag, so its number isn't used twice. Then release a fix.

## Try the package without the installer

```sh
pnpm build
pnpm package 0.0.0
```

This makes `packaging/dist/app`, on any OS. To make the installer from it, on Windows with [Inno Setup 6](https://jrsoftware.org/isinfo.php):

```sh
ISCC /DAppVersion=0.0.0 packaging\windows\installer.iss
```
