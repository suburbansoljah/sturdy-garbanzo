#!/bin/sh
# Run from the project root after unzipping over your project.
# Stages every change, including the files that were removed, then commits.
set -e
git add -f android/gradlew android/gradlew.bat \
  android/gradle/wrapper/gradle-wrapper.jar android/gradle/wrapper/gradle-wrapper.properties
git add -A
git commit -m "NRS Title and Chapter filter; all cited statutes on Crime Elements; trim unused packages and files"
echo "Committed. Now run: git push"
