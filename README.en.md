# Gmail Email Extractor

Google Apps Script that extracts every email address from a Gmail mailbox and exports them to a Google Sheet.

## Features

- Scans all Gmail folders: inbox, sent, drafts, spam, trash, archives and labels.
- Extracts addresses from headers (From, To, CC, BCC) and from message bodies.
- Deduplication: one row per address, keeping the most complete name.
- Ranking by number of occurrences.
- Auto-resume: the script handles the Google Apps Script 6-minute execution limit and picks up where it left off, using a time-based trigger.
- Incremental save: writes to Google Sheets every 5 batches to limit data loss on interruption.
- Filters out system addresses (noreply, bounce, mailer-daemon, postmaster...).
- The script never sends any email and never modifies the mailbox.

## Installation

No local installation is needed: the script runs on Google's servers.

1. Open [script.google.com](https://script.google.com) with the Google account whose Gmail you want to scan.
2. Click **New project**.
3. Delete the default `function myFunction() {}` placeholder.
4. Copy the full content of `gmail_address_extractor_v3.gs` from this repository and paste it into the editor.
5. Save (`Ctrl+S`) and rename the project if you wish.

## Usage

### Start the extraction

1. In the function dropdown, select `extractAllAddresses` and click **Run**.
2. On first run, grant the permissions: **Review permissions**, select your account, then **Advanced** and **Go to project (unsafe)**. This is your own script. The requested access covers Gmail, Drive and Sheets.
3. Let the script work. It runs in chunks of about 5 minutes and reschedules itself automatically until the whole mailbox is scanned. You can close the browser tab.

### Monitor progress

Select `checkStatus` and run it. The execution log shows the folder being scanned, the current offset (number of threads processed) and whether the extraction is complete.

### Output

A Google Sheet named **Gmail Contacts Export** is created in the root of Google Drive and updated regularly.

| Email | Name | Occurrences | Last Updated |
|-------|------|-------------|--------------|
| contact@example.com | John Doe | 47 | 2026-11-30 11:00 |

At the end of the extraction, the table is sorted by occurrences in descending order.

### Available functions

| Function | Description |
|----------|-------------|
| `extractAllAddresses` | Start or resume the extraction |
| `checkStatus` | Show current progress in the log |
| `resetExtraction` | Reset the position counters (does not delete the sheet) |
| `forceSave` | Force an immediate save to the sheet |

### Notes

- On large mailboxes (10+ years of history), extraction can take several hours across multiple automatic relaunches.
- `resetExtraction` only resets the position counters. Data already in the sheet is reloaded at startup and merged with the new results.

## Project structure

```
gmail_address_extractor_v3.gs   Google Apps Script file
README.md                       Documentation
```

## License

MIT

## Author

Yann PHILIPPE - FLOWIM
