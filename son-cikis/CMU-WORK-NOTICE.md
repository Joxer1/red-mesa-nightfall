# Existing motion capture recordings used in Son Çıkış

The data used in this project was obtained from mocap.cs.cmu.edu. The database
was created with funding from NSF EIA-0196217.

* Subject 115, trial 06 (knee-bend box pickup)
* Subject 14, trial 13 (floor mopping)
* Subject 115, trial 01 (waist-bend reach for setting down stock)

The game uses short, encoded motion excerpts retargeted at runtime. Object
contact follows the game's actual carton sides and mop shaft. The BVH files
themselves are not included. The import script can reproduce the game data
from the BVH conversions at https://github.com/una-dinosauria/cmu-mocap.

Usage: https://mocap.cs.cmu.edu/ and https://mocap.cs.cmu.edu/faqs.php.
These terms allow embedded commercial use and redistribution but prohibit
direct resale of the motion data, including conversions.
