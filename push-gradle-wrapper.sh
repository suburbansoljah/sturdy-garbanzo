#!/bin/sh
# Run from the project root after unzipping over your project.
# Stages every change, including the files that were removed, then commits.
set -e
git add -f android/gradlew android/gradlew.bat \
  android/gradle/wrapper/gradle-wrapper.jar android/gradle/wrapper/gradle-wrapper.properties
git add -A
git commit -m "Add SFST tool, bottom navigation option, beta version, Miranda note tweak"
echo "Committed. Now run: git push"
