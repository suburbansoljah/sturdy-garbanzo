#!/bin/sh
# Run from the project root after unzipping over your project.
# Stages every change, including the files that were removed, then commits.
set -e
git add -f android/gradlew android/gradlew.bat \
  android/gradle/wrapper/gradle-wrapper.jar android/gradle/wrapper/gradle-wrapper.properties
git add -A
git commit -m "Use the full NRS text library for the NRS tab and charge cards; remove source labels"
echo "Committed. Now run: git push"
