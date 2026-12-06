# Dealership assets

All models here are ready-made by **Grab3D** under the [CC0 1.0 public domain dedication](https://creativecommons.org/publicdomain/zero/1.0/). See `GRAB3D-CC0.txt` for the publisher’s distribution notice, including the original production disclosure. The publisher also supplies free Blender source files on the model pages.

| Game file | Original model and source | Original GLB | Original SHA-256 |
|---|---|---|---|
| `showroom.glb` | [Car Dealership](https://grab3d.com/models/buildings/car-dealership/) | [GLB](https://grab3d.com/dl/car-dealership/car-dealership.glb) | `f16b3c39082c7b3db853ab378634ecab13eb0c577b11f218c7637473b66cfc5d` |
| `rally-hatch.glb` | [Rally Car](https://grab3d.com/models/vehicles/rally-car/) | [GLB](https://grab3d.com/dl/rally-car/rally-car.glb) | `96301ed4a42b05ce21913b91a4180b249275f1c9c8b8f3957916e5d114be78a8` |
| `utility-pickup.glb` | [Pickup Truck](https://grab3d.com/models/vehicles/pickup-truck/) | [GLB](https://grab3d.com/dl/pickup-truck/pickup-truck.glb) | `2f7857c8405552b355cdd1a7ef941d03ef60d1988bd1c24e5b8cffea82d6c3fb` |
| `desert-suv.glb` | [SUV](https://grab3d.com/models/vehicles/suv/) | [GLB](https://grab3d.com/dl/suv/suv.glb) | `56565b2b4bfc4c52f0d71b01f02f9022c817c7e98c2152f0c0dccb8ab44c77aa` |

For the web game, the dealership's five decorative cars were removed so the purchasable display vehicles can take their place. Base colors were resized (768 px at the dealership, 512 px for the cars); normal and packed metalness/roughness maps were dropped, with a matte material used instead. Unused buffers/materials were removed and duplicate materials consolidated. The visible models are still the publisher's geometry; wheel pivots and glazing nodes are unchanged.

| Game file | Bounds (X width, Y height, Z length; metres) | Position triangles | Approx. size |
|---|---|---:|---:|
| showroom | 24 × 8.20 × 24 | 12,096 | 639 KiB |
| rally-hatch | 1.90 × 1.69 × 4.39 | 19,726 | 679 KiB |
| utility-pickup | 2.26 × 1.97 × 5.28 | 33,909 | 929 KiB |
| desert-suv | 2.18 × 1.82 × 4.65 | 35,368 | 980 KiB |

Every car uses +Y up, +Z forward, y=0 at the bottom of the tires. The respective node prefixes are `rally-car`, `pickup-truck`, and `suv`. Moving parts supplied in the files: `*_wheel_fl`, `*_wheel_fr`, `*_wheel_rl`, `*_wheel_rr` (local centers), and the glazing as `*_windows`. Doors are not supplied as independent meshes. The pickup also provides `pickup-truck_tailgate`. The showroom looks onto +Z.
