---
on:
  pull_request:
    types: [opened, synchronize]
permissions:
  contents: read
  actions: read
safe-outputs:
  add-comment:
    max: 1
engine: claude
timeout_minutes: 30
tools:
  bash:
    - "npm install"
    - "npm ci"
    - "npm run stats:histogram"
    - "npx playwright install --with-deps chromium"
    - "ls -la recordings/playwright/"
    - "cat test-results/**/autoplay-histograms.txt"
  edit:
---

# Autoplay Histogram Test on Pull Request

When a new pull request is opened, run the autoplay histogram test and post the results as a comment on the PR.

## Task

1. Install dependencies with `npm ci`
2. Install Playwright browsers with `npx playwright install --with-deps chromium`
3. Run the histogram test: `npm run stats:histogram`
4. Find the generated histogram image at `recordings/playwright/autoplay-histogram.png`
5. Find the histogram text data in the test results attachments
6. Create a comment on PR #${{ github.event.pull_request.number }} with:
   - A summary of the test results
   - The histogram text data formatted in a code block
   - The histogram image embedded using `![Autoplay Histogram](path-to-image)`
   - The test video embedded (if available in test-results directory)

## Important Notes

- The test generates a histogram image at `recordings/playwright/autoplay-histogram.png`
- The test also creates video recordings in the `test-results` directory
- Use the Playwright test artifacts to find both the image and video
- Format the comment nicely with markdown
- Include statistics like average, min, and max scores for each difficulty level
