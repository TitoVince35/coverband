-- A band leader can now join an existing band (#386): the journals only hide the founder's join
-- ("created the band" says it), marked `founder` in its data. Every leader's join recorded so far
-- is a founder's: there was no other way to join as one. Only changes event data: the release
-- still serving while this runs hides them either way.
UPDATE activity
SET data = coalesce(data, '{}'::jsonb) || '{"founder": true}'::jsonb
WHERE action = 'member.joined' AND data->>'role' = 'leader';
