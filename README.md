# Shopping_app

A shopping list web app for ticking things off as you shop. It matches the look of Wealth Tracker and works the same way: one `index.html`, no build step, installable on your phone's home screen, and works offline in the shop. Everything is stored on the phone, and you can choose to share it between phones (yours and your partner's) through your Netlify site.

## Features

- **Getting around**: the app has six places. **Home** shows a card for each part at a glance: what's left on the shopping list and today's meal, what's in the pot and today's chores, the next car date due and jobs to do, the next birthday or renewal, and net worth and this month's spending, with buttons straight into each one. **Shopping**, **Pocket money**, **Cars**, **Family** and **Wealth** are the other five. On a phone, switch between them with the bar across the top (badges show what's left to get and chores still to do), and the bar at the bottom shows only the sections of the place you're in. The ⚙︎ button at the top right opens Settings, including light/dark mode and sharing. On a computer, the side bar lists the six places and opens out the sections of the one you're in. Each place has its own colour (blue Home, teal Shopping, purple Pocket money, orange Cars, pink Family, green Wealth), matching its card on Home: buttons, links, highlights and the phone's top bar all take that colour. Shopping keeps teal, and Shopping reopens on whichever section you used last. A phone set up as a child's phone doesn't show Cars, Family or Wealth anywhere.

- **Lists**: as many lists as you like (Big shop, Aldi, Party…). Tap an item to tick it into the basket, or **Tick all** for the whole list or one aisle at a time, with a progress bar.
- **Cost estimates**: every list shows a rough total, and each item a rough price, from built-in typical UK supermarket prices (pack sizes included, so 3 tbsp of soy sauce costs a bottle). Recipes and planned meals show what they cost to buy and roughly what they cost a serving. Pick Budget, Standard or Premium prices in Settings, or turn estimates off. A price you type in for an item always wins.
- **Smart adding**: type `2 x milk`, `400g mince` or `apples, bread, eggs` and quantities are pulled out. Adding the same item twice merges it (carrot + carrots → one line, with quantities added up).
- **Item history**: everything you've added before pops up as you type, with "Often bought" suggestions when the box is empty. The aisle, usual quantity and price are remembered.
- **Aisles**: items are sorted into Fruit & veg, Bakery, Meat & fish, Dairy, Cupboard, Frozen and so on. You can also group the list by source (which container or recipe an item came from) or A–Z.
- **Containers**: reusable groups of items, e.g. **Parrot food** with all the fruit and veg it needs. Add the whole container to a list, or tick just the bits you need this week. You can also save any list as a container.
- **Meal plan**: plan recipes onto days of the week from the recipe sheet ("Meal plan" picker) or from the **Meals** tab. Planning adds the ingredients to your list and puts the meal on that day. Each planned meal has a **change** (⇄) and **remove** (×) button: removing or swapping a meal can take its ingredients back off your list (only what's still to get, and quantities other meals need are kept). Tap a planned meal to see its ingredients (scaled to the servings you planned) and the method while you cook, mark it cooked, move it to another day, or jot down non-recipe meals like "Leftovers".
- **Share a meal plan**: tap **Share** on the Meals tab to send the week's plan as a message, with a link to each recipe. The links open the app on the other person's phone, where they can read the recipe, save it, plan it and shop for it, or copy the whole week into their own plan. The plan and its recipes are saved as a read-only copy by `/api/plans` ([netlify/functions/plans.mts](netlify/functions/plans.mts)), also in Netlify Blobs; sharing again makes a new link.
- **Ideas for your next meal**: once a meal is planned, the Meals tab spots fresh things it'll leave over (half a pot of cream, the rest of a bunch of spring onions) and suggests your recipes that use them up, or share ingredients you're already buying, along with what else they'd cost. If none of your recipes fit, it writes a Claude prompt for a recipe that uses up the leftovers.
- **Your own recipes**: tap **New recipe** to save the quick meals you make all the time, like pizza night or chicken burgers. Give it a name, list what you buy for it (no amounts needed), and add a few notes on how you make it. Shopping for it puts those items on your list, you can plan it like any other recipe, and the **Our recipes** filter shows just yours.
- **Recipes from Claude**: tap **Import** to import `.md` recipe files (or drop them on the page, or paste one). Scale the servings, untick what you already have (cupboard staples start unticked), and add the rest to your list.
- **In the cupboard**: spices, sauces, oils, tins, pasta, rice, frozen bits and your staples last more than one meal. When you buy one, the app counts a pack's worth; each recipe you shop for uses some, and it stays off your list until there isn't enough left. Garlic cloves in recipes become garlic purée from a tube (about a teaspoon a clove), which you can turn off in Settings. **Import → Ask Claude for a recipe** copies a ready-made request that makes Claude reply in the right format.
- **Recipe library**: 202 ready-made recipes come with the app: chicken, beef, pork, lamb, fish and vegetarian, from quick breakfasts and lunches, cheap and easy family meals, weeknight dinners, fakeaways and European street food like gyros to pies, soups, moussaka and a Sunday roast. Tap **Recipe library** on the Recipes page and tick the ones you want.
- **Favourites and finding meals**: tap the ☆ on any recipe to make it a favourite. Favourites come first on the Recipes page (with a **Favourites** filter), followed by the meals you plan most. When you pick a meal for a day, or a recipe to shop for, there's a search box and the list starts with your favourites and the meals you have a lot, then everything else A–Z. Searching for something that isn't a recipe ("takeaway") offers to add it to the plan as a note.
- **Today**: the Meals tab opens with what's planned today and tomorrow, and the shopping list shows it in a bar at the top.
- **Recipe filters**: filter your recipes by what's in them (**Chicken**, **Beef**, **Pork**, **Lamb**, **Fish & seafood**, **Vegetarian**), worked out from the ingredients, and by their tags (**Dinner**, **Quick**, **Comfort food**…), so it's easy to mix up the week. Use the chips at the top, or tap a tag on any recipe card (or inside a recipe) to filter by it, and tap more to narrow it down.
  - Picking several groups shows any of them, e.g. Chicken + Vegetarian.
  - Picking several tags shows recipes with all of them, e.g. Quick + Comfort food. Switch to **Any of them** to widen it instead.
  - Groups and tags combine, so Vegetarian + Quick shows quick vegetarian recipes.
  - **Budget** picks out recipes that come to about £1.50 a serving or less, worked out from the cost estimates (so it works for your own recipes too, and follows the Budget/Standard/Premium setting).
- **Finish shop**: saves the ticked items to History and clears them. Anything you didn't get comes off the list too (it's noted on that shop in History, ready to add again), or you can choose to keep it for next time or move it to another list.
- **History**: past shops (with "add these again"), most-bought items, and a searchable "Buy again" list.
- **Share between phones**: Settings → *Start sharing* gives you a household code and an invite link. Any phone that joins sees the same lists, containers, recipes and history, and ticks show up on the other phone within a few seconds. Each phone keeps its own theme and open list.
- **Pocket money**: a chore chart for a child on the **Pocket** tab. **Today** is a big to-do list of today's chores, with confetti and a cheer for every tick and a ⭐ when the day's done. **This week** shows every day, with **Tick everything** and **Reset week**, and earlier weeks to catch up on. Ticking every box in a week earns the weekly amount (£10 to start), or set it to pay a share for each box. What's earned builds up week to week **in the pot**; **Money** shows it, the history, and **Pay out** for when you hand it over. A 🔥 streak counts days in a row with everything done. In **Set up**, add your own chores with an emoji, choose which days each one needs doing, and change how much is earned each week (changes count from this week; past weeks keep what they earned). Savings with 10% monthly interest are still there too. With sharing on, the child's phone and yours show the same chart.
- **Parent PIN and checking**: set a parent PIN in Pocket → Set up, then on your child's phone choose **This phone → [name]'s**. On that phone, Set up, Pay out, checking ticks, Tick everything, Reset week and the app's Settings all need the PIN (it unlocks for 10 minutes, with a **Lock** button). Their ticks show as *Waiting for OK* and don't add anything to the pot until a parent OKs them on the **Check** screen (one at a time, or all at once), or sends one back as **Not done**. Ticks made on a parent's phone count straight away. Only a hash of the PIN is stored, and it's a lock for little fingers rather than proper security.
- **Four ways to earn, gentlest first** (Pocket → Set up → How it's earned; changes count from this week):
  - **Per box**: each box done earns its share of the weekly amount.
  - **Tough** (the default for new set-ups): each box done earns its share, but a missed box costs double, and missing the same chore again costs more each time (one extra box the 1st time, two the 2nd, three the 3rd). Three misses of different chores out of 21 still earns £7.14 of £10.
  - **Full days**: each day with every chore done earns a day's share; miss anything and that day earns nothing, and repeat misses cost extra.
  - **Whole week**: every box or nothing.

  Today shows what each chore (or the day) is worth and warns what another miss of an already-missed chore would cost. Ticks waiting for a parent's OK don't count yet, and the top of the Pocket screen shows how much more they'll add once checked.
- **Weekly report**: **Pocket → Report** shows any week: a verdict, what was earned out of what was possible, a chore-by-day grid (✅ done, ⏳ waiting for OK, ↩️ sent back, ❌ missed), the money worked out line by line including repeat-miss costs, and the last 8 weeks side by side. **Share report** sends it as a message. On Mondays and Tuesdays, Today starts with how last week went.
- **IOUs**: gave some money early, like £2 for Roblox? **Pocket → Money → IOU** records it with what it was for. It comes off what's in the pot, so if she earned £10 that week, **Pay out** offers £8. IOUs show in the money history, in that week's report (earned, the IOU, and what's left), and in the shared report text. On the child's phone, adding or removing one needs the parent PIN.
- **Cars**: the family's cars, in [public/cars.js](public/cars.js). Each car has its number plate, a picture of the car from above (tap a part, like a wheel or the dashboard, to add a job there; parts with a job to do show in red), a to-do list, and when the **MOT**, **service**, **road tax**, **insurance** and **breakdown cover** are due, each with a green date, an amber "in N days" for the next month, or red when it's late. Tick a job done with what it cost and the mileage, or tap a date and **Renewed** / **Passed** to move it on a year (tax: 6 months or a year); both go into the car's work history. Log the mileage whenever you like. **Running costs** estimate what each car has cost over the last year: fuel (or charging, for an electric car like the Nissan Leaf) worked out from the miles driven, its MPG (or miles per kWh) and the price per litre (or kWh) you set in Edit, plus jobs and renewals with a cost, and the cost per mile. The fuel type comes in from the MOT history too. **MOT history** brings in every test's mileage, advisories and defects and the next MOT date: paste the results page from gov.uk's *Check MOT history*, or tap **Look it up** once the API keys are set (see Deployment). The latest test's advisories and defects go straight onto the to-do list, tagged *MOT advisory*, *MOT minor* and so on and placed on the right part of the car; an advisory that's already a job (or was done, or that you deleted) isn't added again. Older ones can be added with **+ Job**. **Due** lists every date soonest first, and **Add to calendar** saves them all to your phone's calendar with reminders two weeks and a day before. Home shows what's due next and how many jobs there are, and the Cars button in the top bar shows a badge for anything due within a month. Shared with your household like the rest; a child's phone doesn't show it.
- **Bank connections in Wealth**: connect your bank once (Wealth → Settings → Bank connections) and **From the bank** brings in new transactions and balances, through the same check as an imported statement. Needs Enable Banking keys (see Deployment).
- **Paying out pocket money**: **Money** splits the pot into **Ready to pay** (what finished weeks earned, up to last Sunday, and hasn't been paid) and **This week so far** (still changing until Sunday). **Pay out** offers *Up to last Sunday*, *Including this week so far* or another amount, and each past week in the history shows **Paid**, **Not paid yet** or how much is still to pay. An IOU comes off the week it was given in.
- **Meals that last more than one night, and moving meals around**: open a planned meal and set **Lasts** to 2 or 3 nights; the nights after show as leftovers on the plan, on Today and on Home, and the recipe remembers so it lasts that long next time it's planned. The 📅 button on a meal (or **Move or swap**) moves it to another night; if that night already has something, you can swap them round or have both. **Push this and the rest back a night** moves that meal and every one after it a night later, for when plans change.
- **Family**: birthdays, gift ideas and renewals, in [public/family.js](public/family.js). **People** has everyone's birthday (with the age they're turning if you know the year), a gift budget, and gift ideas you can jot down whenever you think of one; tick one as bought and it moves to *Bought and given* for that year, so you can see what you've spent and not give the same thing twice. Within a month of a birthday, **Card on the shopping list** adds a birthday card to the first list. **Other dates** are anything else that comes round every year, like a wedding anniversary. **Renewals** are things like passports, driving licences, home insurance, the boiler service, broadband and phone contracts, the TV licence and subscriptions: when each is due, how often it comes round, what it costs (and roughly what they all cost a year), and **Renewed** to move it on and keep a note of the price. **Coming up** puts them all in date order, and **Add to calendar** saves birthdays every year and renewals on their date. Home shows the next one, and the Family button shows a badge for birthdays in the next week and renewals in the next fortnight. Shared with the household; a child's phone doesn't show it, so gift ideas stay secret.
- **Calendar** (Settings → Calendar): a private link your phone's calendar or Google Calendar subscribes to, with birthdays and other dates (every year), renewals, car dates and, if you want, planned meals. It stays up to date as you change things in the app (calendars check every few hours). Both grown-ups' phones show the same link. The link can be replaced if it's ever shared by mistake, and the old one stops working. ([netlify/functions/calendar.mts](netlify/functions/calendar.mts), [netlify/shared/ics.mts](netlify/shared/ics.mts))
- **Receipts**: give the AI assistant a photo of a receipt (through the MCP connection, below) and it records it: every price is remembered so the app's estimates use what you really pay, things that were on the shopping list come off it, and you're told what you bought that wasn't on the list. The receipt goes into **History** (marked 🧾, with the extras in pink); if you'd already tapped **Finish shop** that day, the receipt fills that shop in with the real prices. Items are tagged (treat, alcohol, healthy and so on), so later you can ask things like "what treats did we buy this month?".
- **Reminders**: notifications on each phone (Settings → Reminders, needs sharing on). The server works out what's due from the household's shared data every 15 minutes ([netlify/shared/reminders.mts](netlify/shared/reminders.mts)) and sends it: at your morning time, birthdays and other dates (a week before, the day before, on the day), renewals (a month, a week and a day before, and on the day) and car dates (two weeks and a day before, and on the day); in the evening, pocket money ticks waiting for your OK, and if you want, what your child hasn't done yet. On the child's phone, a nudge at a time you choose if there are jobs still to tick. On Sunday evening there's a **round-up** of the week ahead (birthdays, renewals and car dates in the next seven days, how many days have meals planned, and how the child's week went); the child's phone gets how their own week went. Each phone chooses what it gets and when, and **Send a test** checks it works. On an iPhone they work from the app on the Home Screen (iOS 16.4 or later), not in Safari itself. Four or more at once arrive as one.
- **Wealth**: the Wealth Tracker now lives in this app too. Open it from Home, the bar across the top on a phone, or the side bar on a computer. Everything it did is still there: net worth snapshots, budget and bank statement imports, trends, history, goals and backups. With sharing on, Wealth is shared between the grown-ups' phones; a phone set up as a child's in Pocket money doesn't get it at all. Moving from the old Wealth Tracker site: tap **Send everything to the Shopping app** on it, then enter the code it shows in Wealth → Settings → **Bring from the old Wealth Tracker** (or tap its **Open the Shopping app** link). The data travels through `/api/sync` under that one-time code and is wiped from the server once it's brought in; the sync function accepts calls from the old site's address for this, and from no other site. A backup file (Back up now there, Restore / import here) still works too.
- **Keep screen on** while shopping (on phones that support it), share a list as text, undo on deletes, light/dark theme, and backup/restore to a file.

## Recipe format

See [docs/recipe-format.md](docs/recipe-format.md). There's an example in [public/recipes/chicken-stir-fry.md](public/recipes/chicken-stir-fry.md).

The recipe library is the `.md` files in [public/recipes/](public/recipes/). To add one, put the file there and add its name to [public/recipes/index.json](public/recipes/index.json).

## Putting it on a phone

There's no app store download: it's a web app you add to your home screen.

- **iPhone**: open the site in Safari, tap **Share**, then **Add to Home Screen**.
- **Android**: open the site in Chrome, tap the **⋮** menu, then **Install app** (or **Add to Home screen**).

To share lists, tap **Settings → Start sharing** on the first phone, then **Send invite** to the other person. On iPhone the home screen app keeps its own storage, separate from Safari. So on the second iPhone, add the app to the home screen first, open it from there, and use **Settings → Join with a code**.

## How sharing works

Each phone keeps working from its own copy, offline included. When something changes, it's sent to `/api/sync` ([netlify/functions/sync.mts](netlify/functions/sync.mts)), which keeps one copy per household in [Netlify Blobs](https://docs.netlify.com/build/data-and-storage/netlify-blobs/). Phones check for each other's changes every few seconds while the app is open.

- A save only goes through if it was made on top of the latest copy. Otherwise the phone gets the latest copy back, merges the two and tries again. Lists, items, containers, recipes and past shops are matched by id, so two people adding, ticking and removing different things at the same time all survives. If both change the very same thing, the last phone to save wins.
- The household code is the password: anyone with it can read and change that household's lists. It's 16 random characters, and the server stores the data under a hash of the code rather than the code itself.
- Deploy previews and `netlify dev` use their own store, so testing never touches the real lists.
- Wealth syncs the same way but under its own code, made from the household code, so the shopping data and the money data are kept apart. A phone set up as a child's phone in Pocket money never asks for it, and its Wealth page shows a lock screen.
- The merge and the server call live in [public/sync-core.js](public/sync-core.js), shared by both pages.

## Talking to it from an AI assistant (MCP)

`POST /mcp` ([netlify/functions/mcp.mts](netlify/functions/mcp.mts)) is a small [MCP](https://modelcontextprotocol.io/) server on the same site, so an assistant can read and change the household's lists directly instead of driving the web page. It uses Streamable HTTP, is stateless (one JSON-RPC message in, one JSON answer back, no session), and speaks protocol versions 2025-11-25, 2025-06-18 and 2025-03-26.

Auth is the household code, as for `/api/sync`: send it in the `X-Household` header, or as `Authorization: Bearer <code>`. Without a valid code it answers 401. The household must already exist (created by joining in the app); the MCP server will not create one from a mistyped code.

Tools:

- `get_lists` — every list, with all items and whether each is ticked.
- `get_list` — one list, by `list_id` or `list_name`, or the first list if neither is given.
- `add_item` — add an item (`name`, optional `qty`, `cat`, `note`, `price`). An item with the same name already on the list and not yet ticked is returned unchanged instead of duplicating it.
- `tick_item` — tick an item into the basket (`done: true`, the default) or untick it, by `item_id`.
- `remove_item` — remove an item, by `item_id`.
- `create_list` — create a new empty list.
- `get_recipes` — the household's recipes, newest first, as summaries.
- `get_recipe` — one recipe in full (ingredients, method and markdown), by `recipe_id` or `title`.
- `add_recipe` — add a recipe from markdown in the [recipe format](docs/recipe-format.md) (`md`). A recipe with the same title already saved is returned unchanged instead of duplicating it.
- `update_recipe` — replace a recipe's markdown by `recipe_id` or `title`, keeping its id so meal-plan links still work.
- `remove_recipe` — remove a recipe, by `recipe_id` or `title`.

The rest of the app ([netlify/shared/mcp-more.mts](netlify/shared/mcp-more.mts)):

- `get_overview` — everything at a glance: the shopping list, today's meals, today's chores and the pot, ticks waiting for an OK, car dates and jobs, and birthdays and renewals in the next 30 days.
- Family: `get_family`, `add_person`, `update_person`, `add_gift_idea`, `mark_gift_bought`, `add_family_date`, `add_renewal`, `update_renewal` (including `renewed: true` to move it on), `remove_family_item`.
- Cars: `get_cars` (with running costs), `add_car_job`, `complete_car_job`, `set_car_date`, `set_car_fuel`, `log_car_mileage`. A car is named by its name, number plate or id, and can be left out when there's only one.
- Pocket money: `get_pocket_money` (this week day by day, earned, the pot split into what's ready to pay from finished weeks and this week so far, IOUs), `tick_chore`, `check_ticks` (OK or send back the child's ticks), `add_iou`, `pay_out` (an amount, or `up_to_last_week`). Ticks made over MCP count as a parent's, so they don't wait for an OK.
- Meals: `get_meal_plan`, `plan_meal` (from a saved recipe or just a name, and how many nights it lasts; nothing goes on the shopping list), `move_meal` (to another day, swapping with what's there, or push it and everything after it back a day), `remove_meal`.
- Receipts: `record_receipt` (shop, date, total and each line with its price, aisle and tags; updates prices, takes bought things off the list, says what wasn't on it), `get_purchases` (between two dates, filtered by tag, shop, words or only things that weren't on the list, with totals by tag, aisle and shop), `remove_receipt`.
- `get_wealth` — read only: net worth from the latest snapshot and its history, each account, goals, and this month's spending against the budget. Wealth is kept under its own code made from the household code, as the app does; it's only there once Wealth has been opened on a phone with sharing on.

Writes read the latest household document, apply the change, and save it only if nobody else saved since (the same revision/etag scheme as `/api/sync`), retrying up to 5 times, so a phone saving at the same time is not wiped out. Everything is stored exactly as the app stores it, so changes show up on the phones as if made on one. Recipes are stored exactly as the app stores an imported one — the markdown parsed with the app's own parser, copied into the function — so keep the two parsers in step if either changes.

Tested locally against a test household: initialize, `tools/list`, and the tools, including duplicate-add, unknown-item/recipe and bad-code cases, and that a recipe added over MCP is stored exactly as the app's own parser would store the same markdown. To try it yourself, run `npx netlify dev` and point an MCP client at `http://localhost:8888/mcp` with the test household code in the `X-Household` header.

## Running it

The app is `public/index.html`. Open it in a browser, or serve the folder locally:

```sh
python3 -m http.server 8000 -d public
```

Sharing needs the Netlify Function too, so to try that locally use the [Netlify CLI](https://docs.netlify.com/cli/get-started/):

```sh
npm install
npx netlify dev
```

## Deployment

Hosted on [Netlify](https://www.netlify.com/). `netlify.toml` publishes `public/` with no build command, and Netlify picks up the functions from `netlify/functions/` (code they share is in `netlify/shared/`). Netlify Blobs needs no setup.

**Optional: bank connections for Wealth.** `/api/bank` ([netlify/functions/bank.mts](netlify/functions/bank.mts)) connects banks through [Enable Banking](https://enablebanking.com/) (open banking, read-only) so Wealth can bring in balances and transactions without downloading statements. To switch it on: make an application in Enable Banking's control panel (for your own accounts), let it generate the key (it downloads a `.pem` file named after the application's id), add `https://<your site>/api/bank/callback` as its redirect URL, and set these environment variables in Netlify, then redeploy:

| Variable | What it is |
| --- | --- |
| `ENABLE_BANKING_APP_ID` | The application's id |
| `ENABLE_BANKING_KEY` | Everything in the `.pem` file (or that text base64-encoded) |

Then in Wealth → Settings → **Bank connections**, **Connect a bank**: you log in on the bank's own site and agree to read-only access (banks ask again every 90 to 180 days). **From the bank** (in Budget) brings in each account's new transactions and today's balance through the same review as an imported statement, one account at a time; transactions already brought in (from the bank or a statement file) are recognised and skipped. Pending transactions wait until they're booked. Bank sessions are kept in Netlify Blobs under a hash of Wealth's household code; a child's phone never sees any of it. A production Enable Banking application asks for a privacy policy URL: use `https://<your site>/privacy.html` ([public/privacy.html](public/privacy.html)); for terms, `https://<your site>/terms.html` ([public/terms.html](public/terms.html)).

**Reminders** need no setup either. `remind.mts` is a scheduled function that runs every 15 minutes on the live site; `/api/push` ([netlify/functions/push.mts](netlify/functions/push.mts)) is where phones turn them on. They're sent with Web Push, encrypted to each phone and signed with the site's own VAPID key, which is made the first time it's needed and kept in Netlify Blobs ([netlify/shared/webpush.mts](netlify/shared/webpush.mts)). Only the browsers' own push services (Apple, Google, Mozilla, Microsoft) are accepted as places to send to. The live calendar (`/api/calendar`) needs no setup either.

**Optional: looking up MOT history and road tax by number plate.** `/api/mot` ([netlify/functions/mot.mts](netlify/functions/mot.mts)) asks the DVSA MOT history API and the DVLA Vehicle Enquiry Service, but only once their keys are set as environment variables in Netlify (Project configuration → Environment variables, then redeploy). Both are free: apply for MOT history at [documentation.history.mot.api.gov.uk](https://documentation.history.mot.api.gov.uk/) and for the Vehicle Enquiry Service at [register-for-ves.driver-vehicle-licensing.api.gov.uk](https://register-for-ves.driver-vehicle-licensing.api.gov.uk/).

| Variable | What it is |
| --- | --- |
| `MOT_CLIENT_ID`, `MOT_CLIENT_SECRET`, `MOT_API_KEY`, `MOT_TOKEN_URL` | From the DVSA's email when your MOT history API access is approved |
| `MOT_SCOPE` | Only if the DVSA gives you one (defaults to `https://tapi.dvsa.gov.uk/.default`) |
| `DVLA_API_KEY` | From the DVLA, for road tax due dates |

Either service works on its own. Without any keys the app says how to set them up and offers pasting from gov.uk instead. Only phones with a household code that exists can use the lookup, so the keys can't be used by anyone else, and they never leave the server.
