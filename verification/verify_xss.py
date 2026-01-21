from playwright.sync_api import sync_playwright, expect
import time

def run(playwright):
    browser = playwright.chromium.launch()
    page = browser.new_page()

    # Go to game
    page.goto("http://127.0.0.1:5000")

    # Start game
    print("Clicking BEGIN SIMULATION...")
    # Using locator based on text to be sure, or aria-label
    page.click("button[aria-label='Begin Simulation']")

    print("Clicking NORMAL...")
    page.click("button:has-text('NORMAL')")

    # Wait for game to load (crew list to appear)
    print("Waiting for game to load...")
    page.wait_for_selector("#crew-status")

    # Short wait to ensure rendering is complete
    time.sleep(2)

    # Check for the crew member text
    print("Checking for escaped HTML...")
    crew_list = page.locator("#crew-status")

    # We want to confirm that the HTML tags are visible as text, meaning they were escaped.
    # If they were rendered as HTML, we wouldn't see the tags in text content.
    expect(crew_list).to_contain_text("Childs<i>Test</i>")

    print("Verification passed! Tags are visible in text content.")

    # Take screenshot
    print("Taking screenshot...")
    page.screenshot(path="verification/xss_prevention.png")

    browser.close()

with sync_playwright() as playwright:
    run(playwright)
