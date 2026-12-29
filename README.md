# How long winners last

**How many days do you have before half of your winning ads are finished, and how many new ones do you need?**

One chart of your winners. Drop an export by ad and by day, and see how long they last, how many are about to go, and how many you found lately.

![The chart with an invented account](docs/screenshot.png)

**[Open it](https://marvin-code-hash.github.io/how-long-winners-last/)**, or download `index.html`. There is nothing to install, and nothing you load is sent anywhere: the page blocks every network request.

## Why not an average of past winners?

Because the ads still running are missing from it, and they are the best ones. On invented accounts where the true answer is 37 days, the ads already finished say 18. This page says 41.

An ad still running counts for the days it has lasted so far. It is the method of medical trials, where some patients are still well when the study ends (Kaplan and Meier, 1958).

## How to read it

Each line is a winner, from the day it became one. Green ones are still running. The white curve is the share of winners still going after each number of days, and the orange bar is the range that holds the true middle about 9 times in 10.

The line under the title compares two numbers: the winners that should finish in the next 30 days, and the ones you found in the last 30. If the first is larger, you are running out.

**The one setting** is what a sale may cost. A winner is an ad with 10 sales at that cost or less. It starts at the average of your file.

An ad is finished on the first day when:

- its spend over 7 days falls under a third of its best 7 days, in money and as a share of the account, or
- its last 14 days cost 1.4 times the setting or more, and bad luck cannot explain it.

The share is there so that the end of a sale period does not end every ad at once.

## Use your data

In Ads Manager, open the Ads tab, break the table down by day and export ad name, amount spent and purchases, as CSV or Excel, in English or French. Take 6 months or more (8 weeks at least), and end the dates about 3 days ago so late sales are in.

Ads with the same name count as one, and "Demo - Copy 2" counts with "Demo". If different ads share a name in your account, rename them in the file first.

`examples/ads-by-day.csv` is the invented account the page opens with.

## What to expect

Invented accounts, cut at the end of the file, then followed until every ad was finished:

| File | Winners in it | True middle | This page | Finished ads only |
| --- | --- | --- | --- | --- |
| 180 days | about 50 | 18 | 18 | 15 |
| 180 days | about 50 | 37 | 41 | 18 |
| 180 days | about 50 | 63 | 67 | 8 |
| 180 days | about 20 | 35 | 40 | 12 |
| 90 days | about 24 | 37 | 40 | 7 |

These are the middle results of 60 accounts. A single account is off by about 20% with 50 winners, and 35% with 20. The page shows the range.

## Limits

- "Finished" does not say why. An ad you switched off to make room counts like one that wore out.
- The rules above are choices. Counting winners from 20 sales instead of 10 gives longer lives. Setting the end at a quarter of the best week instead of a third changes little.
- An ad that comes back after its end is counted as finished once, and as running now.
- Ads already running in the first week of the file are left out of the chart, since their age is unknown. They count in the winners running now.
- A sale period makes winners easier to find and shorter to live. Read the answer with your calendar in mind.
- It takes 5 winners to say anything, and about 20 to say it well.
- Sales are the ones the ad platform claims.
- The import was tested on invented files only. If yours is refused, open an issue with the column names, never the figures.

## Development

    node build.js   # puts src/ and font/ inside index.html
    node test.js    # runs on the script inside index.html, the one people use

There are no dependencies. Edit the files in `src/`, never `index.html`.

## License

MIT. The Geist font is under the SIL Open Font License (`font/LICENSE.txt`). Not affiliated with Meta.
