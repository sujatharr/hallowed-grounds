
### Requirement 15: Structure height
**User Story:** As a landscape designer, I want each structure to have a height, so that later shade calculations know how tall it is.

#### Acceptance Criteria

1. THE Server SHALL store an optional `height` on each Structure, as a finite number of metres from 0 to 30 inclusive.
2. THE Server SHALL use these Default_Height values: `house` 5, `shed` 2.5, `fence` 1.8, `glasshouse` 2.5, `shade_house` 2.5, `netted_enclosure` 2, `water_tank` 2, `compost_bin` 1, `seating` 0.5, `patio` 0 and `path` 0.
3. WHEN `add_structure` succeeds without a `height`, THE Operations SHALL store the Default_Height of the Structure's type as its `height`.
4. WHEN `add_structure` succeeds with a `height`, THE Operations SHALL store that value unchanged.
5. THE Server SHALL include `height` in the `structuredContent` of every tool result and resource that returns a Design, for each Structure that has one.
6. THE `DesignSchema` SHALL accept a Structure with no `height` and a Structure with a `height` from 0 to 30, and SHALL reject any other `height`, so a stored file with an out-of-range height is `corrupt`.
7. WHEN a stored Design file has Structures without `height`, THE Server SHALL load the Design without error and SHALL NOT add a `height` to those Structures.
8. THE Server SHALL NOT use `height` in any placement rule, and `addStructure` and `addBed` SHALL give the same result for any two inputs that differ only in `height`.
9. THE Plan_View SHALL show in the Structure_Tooltip of every drawn Structure, including a Fence, text of the form `<name> (<type>), height <Effective_Height> m`.
10. THE Plan_View SHALL not draw heights or change a Structure's shape or position because of its `height`.
11. THE frontend copy of the wire types in `frontend/src/api/types.ts` SHALL declare `height?: number` on `Structure`.