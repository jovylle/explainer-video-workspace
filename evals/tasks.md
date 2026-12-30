# Eval tasks

Give one task to a fresh agent run. Only line to send: `Follow AGENTS.md. Task: <task>.` Do not help. Then run `npm run score projects/<id> -- --log "<model name>"`.

Each task: 24 to 30 seconds, Tagalog, 4 to 6 shots, vertical 1080x1920, engine chosen by `npm run env`.

1. **Paano nabubuo ang ulan** is the example, so do not use it as a test. (Reference answer: `examples/ulan/`.)
2. **Bakit may araw at gabi**: the Earth turns and faces the sun, then away.
3. **Paano gumagana ang magnet**: iron pieces move toward a magnet, others do not.
4. **Paano gumawa ng kape**: beans, grinding, hot water, pouring (no characters needed: use simple shapes).
5. **Paano lumalaki ang halaman**: seed, water, sun, sprout, leaves.
6. **Paano gumagana ang gripo**: water tank, pipe, valve, flow.
7. **Paano nagiging bahaghari ang ulan at araw**: sun, rain, light split into colors.

Pass: score 14/14 on the first try. Record the model, the date and any hand-help in the `failed` column of `evals/results.tsv`.
