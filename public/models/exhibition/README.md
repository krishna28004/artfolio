# Exhibition visitor models

The two static visitors are textured, real-scale human models adapted from MakeHuman assets and released as CC0 by Innerscene. They are bundled locally so the exhibition does not depend on a third-party model host at runtime.

| Local file | Source | Gallery pose |
| --- | --- | --- |
| `standing-daniel.glb` | https://www.innerscene.com/tools/library/3d-parts/daniel-3d-person-standing-casual-f788af5a | Standing naturally beside an artwork |
| `casual.glb` | https://www.innerscene.com/tools/library/3d-parts/relaxed-stance-3d-person-standing-139755ea | Standing quietly |

Run `node scripts/optimize-exhibition-visitors.mjs <original-directory>` on the three original files. The packer limits textures to 512 pixels, retains transparency, and verifies decoded vertices and triangle winding after Meshopt compression. The viewer adjusts the shirt fit and stance at runtime. Full mode loads the models on approach. Light mode skips them. The figures are adults with a youthful appearance.

The playable sketcher is a stylized teenage adaptation of the CC0 Daniel model listed above. Recreate sketcher.glb with node scripts/build-gallery-player.mjs. The derivation adjusts facial proportions, reduces geometry and textures, and preserves the source clothing. Player.tsx adds the backpack and binds the animated skeleton. The original full-resolution standing visitor remains separate.

Runtime downloads use viewer.glb and reader.glb for background visitors. The two source models above remain build inputs. Run node scripts/build-gallery-player.mjs to create all three runtime variants. The runtime assets total 2,217,712 bytes including the playable character. Light mode skips the background characters and fetches the sketcher only if third person is selected.
