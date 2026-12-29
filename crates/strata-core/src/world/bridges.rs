use super::*;

impl StrataWorld {
    /// Zero-allocation BFS solver detecting bank-to-bank closed arch bridges and snapped-arch cascades.
    pub(crate) fn sync_bridge_arches(&mut self) {
        let n = self.n;
        let cells = self.cells;
        let dirs: [(isize, isize); 4] = [(1, 0), (-1, 0), (0, 1), (0, -1)];

        // Pass 1: shortest step distance along bridge tiles from any adjacent land cell
        self.bridge_dist.fill(255);
        self.bridge_queue.clear();
        for i in 0..cells {
            if self.struct_alive[i] != 2 {
                continue;
            }
            let x = i % n;
            let y = i / n;
            let mut touches_land = false;
            for &(dx, dy) in &dirs {
                let nx = x as isize + dx;
                let ny = y as isize + dy;
                if nx >= 0 && ny >= 0 && nx < n as isize && ny < n as isize {
                    let ni = (ny as usize) * n + (nx as usize);
                    if self.water[ni] <= 0.68 {
                        touches_land = true;
                        break;
                    }
                }
            }
            if touches_land {
                self.bridge_dist[i] = 1;
                self.bridge_queue.push(i);
            }
        }
        let mut head = 0usize;
        while head < self.bridge_queue.len() {
            let u = self.bridge_queue[head];
            head += 1;
            let next_d = self.bridge_dist[u].saturating_add(1);
            let ux = u % n;
            let uy = u / n;
            for &(dx, dy) in &dirs {
                let nx = ux as isize + dx;
                let ny = uy as isize + dy;
                if nx >= 0 && ny >= 0 && nx < n as isize && ny < n as isize {
                    let ni = (ny as usize) * n + (nx as usize);
                    if self.struct_alive[ni] == 2 && self.bridge_dist[ni] == 255 {
                        self.bridge_dist[ni] = next_d;
                        self.bridge_queue.push(ni);
                    }
                }
            }
        }

        // Pass 2: connected bridge components -> bank-to-bank closure & cascading snap detection
        self.bridge_closed.fill(0);
        self.bridge_comp_mark.fill(0);
        let mut closed_count = 0u32;
        let mut active_spans = 0u32;
        let mut collapsed_anchors = [(0usize, 0usize); 8];
        let mut collapsed_anchor_len = 0usize;

        let focused_xy = if self.focused_agent_id != 0 {
            self.agents
                .iter()
                .find(|a| a.id == self.focused_agent_id)
                .map(|a| (a.x, a.y))
        } else {
            None
        };

        for start in 0..cells {
            if self.struct_alive[start] != 2 || self.bridge_comp_mark[start] != 0 {
                continue;
            }
            self.bridge_comp_mark[start] = 1;
            self.bridge_queue.clear();
            self.bridge_queue.push(start);
            let mut qhead = 0usize;

            let mut first_bank = -1i32;
            let mut multi_bank = false;
            let mut any_intact_before = false;
            let mut any_collapsing = false;
            let mut min_lx = n;
            let mut max_lx = 0usize;
            let mut min_ly = n;
            let mut max_ly = 0usize;

            while qhead < self.bridge_queue.len() {
                let u = self.bridge_queue[qhead];
                qhead += 1;
                if self.bridge_was_closed[u] == 1 {
                    any_intact_before = true;
                } else if self.bridge_was_closed[u] == 2 {
                    any_collapsing = true;
                }
                let ux = u % n;
                let uy = u / n;
                for &(dx, dy) in &dirs {
                    let nx = ux as isize + dx;
                    let ny = uy as isize + dy;
                    if nx < 0 || ny < 0 || nx >= n as isize || ny >= n as isize {
                        continue;
                    }
                    let ni = (ny as usize) * n + (nx as usize);
                    if self.water[ni] <= 0.68 {
                        let bid = self.bank_id[ni];
                        if bid >= 0 {
                            if first_bank < 0 {
                                first_bank = bid;
                            } else if bid != first_bank {
                                multi_bank = true;
                            }
                        }
                        let lx = nx as usize;
                        let ly = ny as usize;
                        if lx < min_lx { min_lx = lx; }
                        if lx > max_lx { max_lx = lx; }
                        if ly < min_ly { min_ly = ly; }
                        if ly > max_ly { max_ly = ly; }
                    } else if self.struct_alive[ni] == 2 && self.bridge_comp_mark[ni] == 0 {
                        self.bridge_comp_mark[ni] = 1;
                        self.bridge_queue.push(ni);
                    }
                }
            }

            let is_closed = multi_bank
                || (self.bridge_queue.len() >= 3
                    && min_lx <= max_lx
                    && (max_lx.saturating_sub(min_lx) >= 5 || max_ly.saturating_sub(min_ly) >= 5));

            if is_closed {
                closed_count += 1;
                active_spans += 1;
                for &u in &self.bridge_queue {
                    self.bridge_closed[u] = 1;
                    self.bridge_was_closed[u] = 1;
                }
            } else if any_intact_before {
                // Arch snapped! Trigger cascading failure and imprint scar/fear on adjacent riverbanks.
                for &u in &self.bridge_queue {
                    self.bridge_was_closed[u] = 2;
                    if self.bridge_dist[u] == 1 {
                        let ux = u % n;
                        let uy = u / n;
                        let y0 = (uy as isize - 2).max(0) as usize;
                        let y1 = (uy as isize + 2).min(n as isize - 1) as usize;
                        let x0 = (ux as isize - 2).max(0) as usize;
                        let x1 = (ux as isize + 2).min(n as isize - 1) as usize;
                        for ly in y0..=y1 {
                            for lx in x0..=x1 {
                                if lx.abs_diff(ux) + ly.abs_diff(uy) <= 2 {
                                    let li = ly * n + lx;
                                    if self.water[li] <= 0.68 {
                                        self.shared_scar[li] = (self.shared_scar[li] + 0.34).min(1.0);
                                        self.karma_fear[li] = (self.karma_fear[li] + 0.24).min(1.0);
                                    }
                                }
                            }
                        }
                    }
                }
                let sx = start % n;
                let sy = start / n;
                let mut seen_near = false;
                for &(ax, ay) in &collapsed_anchors[..collapsed_anchor_len] {
                    if ax.abs_diff(sx) + ay.abs_diff(sy) <= 18 {
                        seen_near = true;
                        break;
                    }
                }
                if !seen_near {
                    self.bridges_collapsed_total = self.bridges_collapsed_total.saturating_add(1);
                    if collapsed_anchor_len < collapsed_anchors.len() {
                        collapsed_anchors[collapsed_anchor_len] = (sx, sy);
                        collapsed_anchor_len += 1;
                    }
                }
                if let Some((fx, fy)) = focused_xy {
                    if fx.abs_diff(sx) + fy.abs_diff(sy) <= 32 || self.catastrophe.is_some() {
                        self.focus_recent_events |= 1 << 14;
                    }
                }
            } else if !any_collapsing {
                active_spans += 1;
            }
        }

        self.bridge_crossings = [(0u16, 0u16); MAX_BRIDGE_CROSSINGS];
        let mut bc_len = 0usize;
        for i in 0..cells {
            if self.struct_alive[i] == 2 && self.bridge_closed[i] == 1 {
                let bx = i % n;
                let by = i / n;
                let mut near = false;
                for &(ex, ey) in &self.bridge_crossings[..bc_len] {
                    if (ex as usize).abs_diff(bx) + (ey as usize).abs_diff(by) < 6 {
                        near = true;
                        break;
                    }
                }
                if !near {
                    self.bridge_crossings[bc_len] = (bx as u16, by as u16);
                    bc_len += 1;
                    if bc_len >= MAX_BRIDGE_CROSSINGS {
                        break;
                    }
                }
            }
        }
        self.bridge_crossing_count = bc_len;

        self.closed_bridges = closed_count;
        self.active_bridge_spans = active_spans;
    }

}
