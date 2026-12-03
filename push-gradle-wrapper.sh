#!/bin/sh
# Run from the project root. Force-adds the Gradle wrapper and the CI/config fixes, then commits.
set -e
git add -f android/gradlew android/gradlew.bat \
  android/gradle/wrapper/gradle-wrapper.jar android/gradle/wrapper/gradle-wrapper.properties
git add .gitignore .gitattributes .github/workflows/android.yml
git commit -m "Add Gradle wrapper and make Android CI resilient"
echo "Committed. Now run: git push"
