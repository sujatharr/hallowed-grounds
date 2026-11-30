import { z } from 'zod';
import { BedEdgingSchema, PathMaterialSchema } from '../schema.js';
import { TAGS } from '../plants/types.js';

// The tag list is read from the live TAGS, so adding a Tag updates what Styles may reference.
const TagSchema = z.enum(TAGS);

export const StyleSchema = z
  .object({
    id: z.string().min(1),
    name: z.string().min(1),
    oneLiner: z.string().min(1),
    suits: z.array(z.enum(['sunny', 'shady', 'front_yard', 'backyard'])),
    structures: z.array(z.enum(['patio', 'deck', 'gazebo', 'louvred_roof'])),
    pathMaterial: PathMaterialSchema,
    edging: BedEdgingSchema,
    lawnShare: z.enum(['none', 'small', 'medium', 'large']),
    bedStyle: z.enum(['formal_rows', 'mass_planting', 'mixed']),
    preferredTags: z.array(TagSchema),
    avoidTags: z.array(TagSchema),
    palette: z.array(z.string().min(1)),
  })
  .strict();

export type Style = z.infer<typeof StyleSchema>;
export type StyleCatalogue = { styles: Style[] };
