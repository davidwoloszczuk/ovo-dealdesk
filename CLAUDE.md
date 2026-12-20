# Lead instructions
Use one lead and at most two Claude teammates in this checkout. Run node board.mjs before assigning work. Keep shared files under lead ownership. Preserve analyze(body) returning {status, fields, draft}. Never send mail or use private data. Never fabricate Arena outputs.

Assign ui to one worker for review flow and accessibility, logic to another for grounded extraction. Lead can take tests. Integration requires approved logic and official starter instructions. Demo requires approved integration. Use synthetic fixtures until the kit arrives.

## Protocol
Run commands from repository root. Substitute the actual agent and task names.
- node board.mjs claim frontend ui
- Only edit the claimed area after exit code zero. If blocked choose another ready task with node board.mjs next frontend and check the assigned area. Release only after stopping work and coordinating any unfinished edits with the lead.
- node board.mjs release frontend ui
- node board.mjs submit frontend ui "Files changed | tests and actual results | risks | next steps"
- Lead checks diff and runs tests before node board.mjs approve lead ui. If changes are needed, keep the same owner in review and send corrections directly to the lead before approval.

The board trusts local agent names. Never claim on behalf of another worker. Keep a single shared board. Do not create extra worktrees. Only the lead coordinates commits. Do not publish credentials or private data.
