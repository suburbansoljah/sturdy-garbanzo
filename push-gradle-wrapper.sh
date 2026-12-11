#!/bin/sh
# Run from the project root after unzipping over your project.
# Stages every change, including the files that were removed, then commits.
set -e
git add -f android/gradlew android/gradlew.bat \
  android/gradle/wrapper/gradle-wrapper.jar android/gradle/wrapper/gradle-wrapper.properties
git add -A
git commit -m "Move Local to menu as Ordinances, Call Notes tab, add-your-own sections, tutorial"
echo "Committed. Now run: git push"
