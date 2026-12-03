# QUIZ AUCTION

Real-time multiplayer quiz auction: administrator creates a room and uploads a `.txt` quiz; participants join with a room code and nickname on their phones.

## Run locally
1. Install Node.js 18 or newer.
2. Open this project folder in Terminal / Command Prompt.
3. Run `npm install`
4. Run `npm start`
5. Open `http://localhost:3000` on the host computer.

For phones on the same Wi-Fi, open `http://YOUR-COMPUTER-LAN-IP:3000` and share the room code.

## Online hosting
Deploy this Node.js project to a host that supports persistent Node processes and WebSockets (for example Render, Railway, or a VPS). Set the start command to `npm start`. Share the deployed site's URL and room code with participants. Do not use static-only hosting.

## Test file format
Use one blank line between questions. Four options are required. The answer key must be included:

1. Zahm kasalligining qo‘zg‘atuvchisi qaysi?
A) Treponema pallidum
B) Neisseria gonorrhoeae
C) Escherichia coli
D) Staphylococcus aureus
Answers: 1-A

2. So‘zak kasalligining qo‘zg‘atuvchisi qaysi?
A) Treponema pallidum
B) Neisseria gonorrhoeae
C) Streptococcus
D) Salmonella
Answers: 2-B

## Game rules in this starter version
- Each player starts with 100 points.
- Auction bids rise by +1, +2, or +3 and cannot exceed 25.
- The highest bidder wins the right to answer.
- The winning bid is deducted when the auction closes.
- Correct answer returns 1.5× the bid (stake plus a 50% bonus); incorrect answer loses the bid.
- Each auction lasts 20 seconds.

## Important
This is a starter version. Rooms are stored in server memory, so restarting the server clears active games. Use a trusted host and avoid entering private or sensitive information.
