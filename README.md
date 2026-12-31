# Still — a product photography chat

A seller has one bottle and needs two shots: a warm campaign image and a clean listing image. Still keeps the first shot in the thread so the second brief can be as short as “Keep the bottle. Replace the stone with white acrylic.”

## Version 1

- Start with a brief or edit one of three examples. Each example fills the composer without spending credits.
- Attach a photo or short MP4 to show the actual product. Choose image or video and request an aspect ratio.
- See the agent's status, answer questions, approve or reject requests, and stop running work.
- View the result in the chat, open the original, and request an edit in the same conversation.
- Reopen up to 30 chats in this browser. Reopening a running job checks its existing response ID.

## Version 2, in priority order

1. **Compare two takes side by side.** Let a seller catch a changed label or cap before publishing.
2. **Save selected originals to a private account.** Let people retrieve approved files after fal links expire or they change devices.
3. **Save a lighting recipe.** Reuse a consistent look across the rest of a catalogue.
4. **Show cost estimates and set a spending limit.** Help a small team decide when a video is worth the extra spend.

## Run locally

Use Node.js 22.22+ (Node 24 recommended), npm and a funded [fal key](https://fal.ai/dashboard/keys) with the **AGENT** preset. Generation can incur charges. The only required environment variable for live requests is FAL_KEY. PORT is optional and defaults to 3000.

~~~sh
git clone https://github.com/Sriram-012/still-studio.git
cd still-studio
npm ci
~~~

Create a file named .env beside package.json. Put your real key after the equals sign. Keep it private.

~~~dotenv
FAL_KEY=your_key_here
~~~

~~~sh
npm test
npm start
~~~

Open http://127.0.0.1:3000 in a modern browser. Restart the server after changing .env. Without a key, the interface opens and Generate shows setup instructions. The three generated example photos are design assets, never substituted for live results.

## Two-turn check

1. Choose Golden hour, leave Image and 1:1 selected, then click Generate. Respond to any approval or question. Expect a picture in the thread with an Open original link.
2. Ask “Keep the bottle and camera angle. Change the surface to white acrylic and soften the shadows.” Compare both results. Start a new chat, then reopen the first from History.

## Implementation and limits

- server.js serves the UI and a same-origin JSON endpoint on loopback. Only the server sees the key. This is a single-user local app. Add authentication, quotas and per-user storage before hosting it publicly.
- studio.js uses the [fal Agent SDK](https://fal.ai/docs/documentation/agent/sdk/quickstart) pinned in package-lock.json. It creates a background response, retrieves snapshots, answers pending input and cancels by ID. Follow-ups send previous_response_id. A retry reuses the mutation key. After a disconnect, check fal activity before starting a fresh request.
- public/app.js renders text and media, polls active jobs every 2.2 seconds and keeps history in localStorage. The agent chooses the model. Framing and product fidelity depend on that model. Direct URLs can be included in a prompt. File uploads support JPEG, PNG, WebP and MP4 up to 10 MB. Only share files you have permission to send to fal.
- Save originals promptly. Clearing site data removes local history, not remote fal resources. Stop requests may arrive after billable work has begun.
- npm test uses the installed SDK with a simulated HTTP transport. It does not spend credits or verify a live generation.

## Product notes

I chose chat history over a model picker because the hard part of the second shot is preserving the first. If a product label changes, the seller needs the earlier image nearby. A side-by-side comparison would make that check faster.

The main engineering lesson was separating the job from the browser waiting for it. A dropped connection looks like a failed generation to the user. Retrying blindly could start a second paid job. Keeping the response ID makes it possible to check the original task instead.
