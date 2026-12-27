# How fast Halo responds

Measured on 27 December on one fast Linux laptop. Other machines and networks will differ.

## From saving a file to seeing the lesson

Target: under 2 seconds. Ten saves of each kind in real VS Code, timed until the host has the lesson. Drawing it is not included.

| Kind of save | Median | Slowest |
|---|---:|---:|
| New file, overwrite or save in the editor | 0.7 s | 0.7 s |
| Five quick writes, or a file with 1,500 extra lines | 0.7 s | 0.7 s |
| New folder and file | 1.2 s | 1.2 s |

About 0.6 seconds of this is a deliberate wait, because agents write a file several times in a row. When Halo is connected to an agent it also waits for the agent to finish, which is not counted here.

## From the end of an answer to hearing the reply

Target: under 4 seconds. Live Sarvam calls with a synthetic recording, timed until the audio is ready to play. Only a few runs of each, and no real microphone.

| Answer | Runs | Time |
|---|---:|---:|
| A number, in Hindi | 2 | 2.2 s |
| A number, in English | 2 | 2.0 and 3.3 s |
| A number, in Hinglish, before the change below | 2 | 3.3 s |
| Own words, in Hinglish, before the change below | 3 | 4.2 to 4.4 s |
| Own words, in Hinglish, now | 4 | 2.8 to 3.2 s |

Halo used to wait for the Roman text before asking for the voice. Now it asks for the voice first and gets the Roman text meanwhile.

## Lessons and hints

A live lesson took 0.5 to 0.8 seconds in all three languages. Hinglish took 1.4 to 1.7 seconds before the model wrote the Roman text itself. A hint about a saved fix has 3 seconds to arrive, and the built-in message is on screen until then. See [the live results](live-lessons.md).

## Repeat it

`HALO_LATENCY=10 xvfb-run -a npm run test:vscode` prints the save timings. It makes no network calls.
