# App wireframe

Nine phone screens (390 px wide), exported from the design canvas at https://claude.ai/artifact/8AhAstLqiNsbaSeMfXyHXR (private to the owner).

The `.dc.html` files are design-canvas sources. They do not render on their own in a browser, because they rely on the canvas runtime. Read them as the screen specification: the markup carries every label, field, option list and link between screens. All values shown are sample data.

| # | File | Screen | Leads to |
| --- | --- | --- | --- |
| 1 | Main.dc.html | Home: sensor status, quick test, companies | 2, 6 |
| 2 | Sites.dc.html | Company: sites and their areas | 3 |
| 3 | Area.dc.html | Area: machines, duplicate configuration | 4, 5 |
| 4 | Machine.dc.html | Machine: setup summary, trend, report history | 5, 6, 8 |
| 5 | Config.dc.html | Machine setup: type, nameplate, warning limits, advanced data | 4 |
| 6 | Test.dc.html | New test: name, description, four locations | 7, 8 |
| 7 | Reading.dc.html | Take a reading: place sensor, start. The baseline step drawn here was dropped (see spec.md) | 8 |
| 8 | Report.dc.html | Report: warnings, four orbit plots, measurement grid, units switch | 9 |
| 9 | Detail.dc.html | Location detail: per-axis values, orbit, spectrum, movement over time | 7 |

`canvas.json` holds the layout of the screens on the canvas.
