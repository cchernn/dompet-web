import { useState, useEffect } from "react"
import { useParams, useNavigate } from "react-router-dom"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
    Form,
    FormField,
    FormItem,
    FormLabel,
    FormControl,
    FormDescription,
    FormMessage
} from "@/components/ui/form"
import {
    Card,
    CardHeader,
    CardTitle,
} from "@/components/ui/card"
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select"
import { Combobox, type ComboboxOption } from "@/components/ui/combobox"
import { LoadingState } from "@/components/loading-state"
import { zodResolver } from "@hookform/resolvers/zod"
import { useForm } from "react-hook-form"
import { z } from "zod"
import { toast } from "@/lib/toast"
import { getLocation, updateLocation } from "@/api/locations"
import { useCurrentUserId, isOwnedBy } from "@/hooks/use-current-user-id"
import { COUNTRIES } from "@/lib/countries"
import type { Location, LocationPatch } from "@/api/types"

const countryOptions: ComboboxOption[] = COUNTRIES.map((c) => ({ value: c.code, label: c.name }))

const formSchema = z.object({
    type: z.enum(["physical", "online"]),
    name: z.string()
        .min(1, { message: "Name is required" })
        .max(255, { message: "Name must be less than 255 characters" }),
    google_maps_url: z.string().optional(),
    url: z.string().optional(),
    country: z.string().optional(),
}).superRefine((data, ctx) => {
    if (data.type === "physical" && !data.country) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Country is required for physical locations", path: ["country"] })
    }
})

function LocationEditPage() {
    const { location_id } = useParams<{ location_id: string }>()
    const [location, setLocation] = useState<Location | null>(null)
    const [loading, setLoading] = useState(true)
    const navigate = useNavigate()

    const form = useForm<z.infer<typeof formSchema>>({
        resolver: zodResolver(formSchema),
    })

    const {
        formState: { errors, isSubmitting }
    } = form

    const type = form.watch("type")
    const isPublic = location ? location.user_id == null : false
    const currentUserId = useCurrentUserId()
    const canEdit = isOwnedBy(location?.user_id, currentUserId)

    useEffect(() => {
        fetchLocation()
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [location_id])

    async function fetchLocation() {
        try {
            const { data } = await getLocation(location_id!)
            setLocation(data)
            form.reset({
                type: data.type,
                name: data.name ?? "",
                google_maps_url: data.google_maps_url ?? "",
                url: data.url ?? "",
                country: data.country ?? "",
            })
        } catch (error) {
            toast.error((error as Error).message)
        } finally {
            setLoading(false)
        }
    }

    const onSubmit = async (data: z.infer<typeof formSchema>) => {
        if (!canEdit) {
            toast.error("Public locations can't be edited.")
            return
        }
        try {
            // The backend's update_location does NOT re-apply the type-exclusivity
            // nulling that create_location does, so we must always send BOTH
            // fields explicitly here: the one matching the current type gets its
            // value, the other is explicitly nulled — otherwise a type change (or
            // stale prior data) can leave both fields set on the row.
            const body: LocationPatch = {
                type: data.type,
                google_maps_url: data.type === "physical" ? (data.google_maps_url || null) : null,
                url: data.type === "online" ? (data.url || null) : null,
                country: data.type === "physical" ? data.country : null,
            }
            if (data.name && data.name !== location?.name) {
                body.name = data.name
            }
            await updateLocation(location_id!, body)
            toast.success("Location updated.")
            navigate(`/locations`)
        } catch (error) {
            toast.error((error as Error).message)
        }
    }

    const onBack = () => {
        navigate(-1)
    }

    return (
        <div className="min-h-svh m-2 items-center justify-center">
            <Card className="flex flex-col p-6 rounded-2xl shadow-md border items-start justify-start">
                <CardHeader className="pt-0 pb-4">
                    <CardTitle>Location ID: {location_id}</CardTitle>
                    {location && (
                        <p className="text-sm text-muted-foreground mt-1">
                            Visibility: {isPublic ? "Public" : "Private"}
                        </p>
                    )}
                </CardHeader>
                {
                    loading ?
                        <LoadingState />
                    :
                    <>
                    {!canEdit && currentUserId !== undefined && (
                        <p className="text-sm text-muted-foreground mb-4">
                            This location is public or belongs to another user, so it can&apos;t be edited here.
                        </p>
                    )}
                    <Form {...form}>
                        <form className="w-full max-w-screen-md flex flex-col gap-6" onSubmit={form.handleSubmit(onSubmit)}>
                            {/* Type Field */}
                            <FormField
                                control={form.control}
                                name="type"
                                render={({ field }) => (
                                    <FormItem>
                                        <FormLabel>Type</FormLabel>
                                        <Select onValueChange={field.onChange} value={field.value}>
                                            <FormControl>
                                                <SelectTrigger>
                                                    <SelectValue placeholder="Select a location type." />
                                                </SelectTrigger>
                                            </FormControl>
                                            <SelectContent>
                                                <SelectItem value="physical">Physical</SelectItem>
                                                <SelectItem value="online">Online</SelectItem>
                                            </SelectContent>
                                        </Select>
                                        <FormDescription />
                                        <FormMessage>{errors.type?.message}</FormMessage>
                                    </FormItem>
                                )}
                            />

                            {/* Name Field */}
                            <FormField
                                control={form.control}
                                name="name"
                                render={({ field }) => (
                                    <FormItem>
                                        <FormLabel>Name</FormLabel>
                                        <FormControl>
                                            <Input placeholder="Location Name" {...field} />
                                        </FormControl>
                                        <FormDescription />
                                        <FormMessage>{errors.name?.message}</FormMessage>
                                    </FormItem>
                                )}
                            />

                            {/* Conditional URL/Country fields, based on type */}
                            {type === "physical" ? (
                                <>
                                    <FormField
                                        control={form.control}
                                        name="google_maps_url"
                                        render={({ field }) => (
                                            <FormItem>
                                                <FormLabel>Google Maps URL</FormLabel>
                                                <FormControl>
                                                    <Input type="url" placeholder="Google Maps URL" {...field} />
                                                </FormControl>
                                                <FormDescription />
                                                <FormMessage>{errors.google_maps_url?.message}</FormMessage>
                                            </FormItem>
                                        )}
                                    />
                                    <FormField
                                        control={form.control}
                                        name="country"
                                        render={({ field }) => (
                                            <FormItem>
                                                <FormLabel>Country</FormLabel>
                                                <Combobox
                                                    options={countryOptions}
                                                    value={field.value || null}
                                                    onChange={field.onChange}
                                                    placeholder="Select a country"
                                                    searchPlaceholder="Search countries"
                                                    emptyText="No country found"
                                                />
                                                <FormDescription />
                                                <FormMessage>{errors.country?.message}</FormMessage>
                                            </FormItem>
                                        )}
                                    />
                                </>
                            ) : (
                                <FormField
                                    control={form.control}
                                    name="url"
                                    render={({ field }) => (
                                        <FormItem>
                                            <FormLabel>Site URL</FormLabel>
                                            <FormControl>
                                                <Input type="url" placeholder="Site URL" {...field} />
                                            </FormControl>
                                            <FormDescription />
                                            <FormMessage>{errors.url?.message}</FormMessage>
                                        </FormItem>
                                    )}
                                />
                            )}

                            <div className="flex flex-col gap-2 w-full max-w-xs">
                                <Button type="submit" disabled={isSubmitting || !canEdit}>Submit</Button>
                                <Button type="button" onClick={onBack}>Back</Button>
                            </div>
                        </form>
                    </Form>
                    </>
                }
            </Card>
        </div>
    )
}

export default LocationEditPage
